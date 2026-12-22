#!/usr/bin/env python3
"""Fails when something git would publish holds a secret or identifies a person or machine.

  check-private-data.py [ROOT] [--patterns FILE] [--commits REVS...] [--allow-identities]

Generic checks always run: private keys, common token formats, home directories, e-mail addresses and
IP addresses that are not documentation examples. Names only you would recognise (a server, a private
project, your real name) go in a patterns file on your own machine, one regular expression per line,
matched without case: ~/.config/agentic-setup-public/private-patterns.txt by default. Never commit that file,
since the list is itself private; a finding from it prints the pattern's line number, not its text.

Without --commits it reads the files on disk that git tracks or would add. With it, it reads history
instead: every version and path of every file the revisions add, even one a later commit removes, their
messages, their author and committer fields, and a tag's own text. --allow-identities leaves out the
author, committer and trailer addresses, which contributors choose to publish.

It is a net for accidents, not a proof: it knows common formats, and nothing about images or archives.
Exit status: 0 clean, 1 findings, 2 the check could not run.
"""
import argparse
import ipaddress
import re
import subprocess
import sys
from pathlib import Path

DEFAULT_PATTERNS = Path.home() / ".config/agentic-setup-public/private-patterns.txt"
TOKENS = {
    "private key": re.compile(r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----"),
    "token": re.compile(
        r"(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-ant-[A-Za-z0-9_-]{20,}"
        r"|sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|[sr]k_live_[A-Za-z0-9]{16,}"
        r"|whsec_[A-Za-z0-9]{24,}|npm_[A-Za-z0-9]{36}|pypi-[A-Za-z0-9_-]{50,}|hf_[A-Za-z0-9]{30,}"
        r"|glpat-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|xapp-[A-Za-z0-9-]{20,}"
        r"|A[KS]IA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35})"
    ),
    "session link": re.compile(r"claude\.ai/code/session_\w+"),
}
# The Unix form counts only as the start of a path, so a URL's or an API route's /home/ does not.
HOME = re.compile(r"(?:(?<![\w.}>-])(?:/var)?/home/|(?<![\w.}>-])/Users/|(?i:[a-z]:[\\/]+Users[\\/]+))(\w[\w.-]*)")
HOME_PLACEHOLDERS = {
    "you", "user", "username", "me", "name", "example", "demo", "someone", "x", "u",
    # accounts that images, runners and systems create, not people
    "runner", "ubuntu", "node", "vscode", "linuxbrew", "git", "app", "public", "shared", "default",
}
# A literal \n before an address, as JSON and shell strings have it, is not part of the address.
EMAIL = re.compile(r"(?:(?<=\\n)|(?<![\\\w.+-]))[\w.+-]+@((?:[\w-]+\.)+[A-Za-z]{2,})(?![\w.-]*[:/]\w)")
EMAIL_DOMAINS = {
    "example.com", "example.org", "example.net", "box.lan", "necturalabs.com",
    "github.com", "users.noreply.github.com", "anthropic.com",
}
EMAIL_ADDRESSES = {"noreply@openai.com"}
NOT_TLDS = (".example", ".invalid", ".test", ".localhost", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".md", ".rc", ".beta")
TRAILER = re.compile(r"(?:Signed-off-by|Co-authored-by|Reviewed-by|Acked-by):", re.IGNORECASE)
TRAILER_ADDRESS = re.compile(r"<[^<>\s]+@[^<>\s]+>\s*$")
IPV4 = re.compile(r"(?<![A-Za-z0-9.])(\d{1,3}(?:\.\d{1,3}){3})(/\d{1,2})?(?!\.?\d|[A-Za-z])")
VERSION_WORD = re.compile(r"\bv(?:ersion)?[ :=]*$", re.IGNORECASE)
IPV6 = re.compile(r"(?<![\w:.\[])\[?([0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7})(/\d{1,3})?(?![\w:])")
ROUTABLE_V6 = [ipaddress.ip_network(n) for n in ("2000::/3", "fc00::/7", "fe80::/10")]
DOC_NETS = [ipaddress.ip_network(n) for n in (
    "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "127.0.0.0/8", "0.0.0.0/32", "255.0.0.0/8", "2001:db8::/32")]
DOC_NETS.append(ipaddress.ip_network("1.1.1.1/32"))  # a public resolver, used to prove a sandbox has no network


def git(root, *args):
    # Replacement refs are local: without this the check would read the stand-in and the push send the original.
    run = subprocess.run(["git", "--no-replace-objects", "-C", str(root), *args], capture_output=True, check=False)
    if run.returncode:
        raise RuntimeError(run.stderr.decode("utf-8", "replace").strip())
    return run.stdout


def text_of(data):
    """Bytes as lines; dropping NULs makes ASCII text in UTF-16 readable."""
    return data.replace(b"\0", b"").decode("utf-8", "replace").splitlines()


def machine_address(match):
    """The address a match holds, or None for a documentation example, a whole network or no address at all."""
    try:
        address = ipaddress.ip_address(match[1])
        prefix = int(match[2][1:]) if match[2] else address.max_prefixlen
        if prefix < address.max_prefixlen and ipaddress.ip_network((address, prefix), strict=False)[0] == address:
            return None  # a range such as a private network names no machine
    except ValueError:
        return None  # a longer version number, a clock time or code
    return None if any(address in net for net in DOC_NETS) else address


def real_ipv4(match, line):
    return machine_address(match) is not None and not VERSION_WORD.search(line[: match.start()])


def real_ipv6(match):
    address = machine_address(match)
    return address is not None and any(address in net for net in ROUTABLE_V6)


def private_email(match):
    domain = match[1].lower()
    return domain not in EMAIL_DOMAINS and not domain.endswith(NOT_TLDS) and match[0].lower() not in EMAIL_ADDRESSES


def findings(line, private):
    for label, pattern in TOKENS.items():
        if pattern.search(line):
            yield label
    if any(m[1].lower().rstrip(".") not in HOME_PLACEHOLDERS for m in HOME.finditer(line)):
        yield "home directory"
    if any(private_email(m) for m in EMAIL.finditer(line)):
        yield "e-mail address"
    if any(real_ipv4(m, line) for m in IPV4.finditer(line)) or any(real_ipv6(m) for m in IPV6.finditer(line)):
        yield "IP address"
    for number, pattern in private:
        if pattern.search(line):
            yield f"private pattern {number}"


def load_patterns(path, required):
    if not path.is_file():
        if required:
            raise RuntimeError(f"no patterns file at {path}")
        return []
    rows = enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
    return [(n, re.compile(r.strip(), re.IGNORECASE)) for n, r in rows if r.strip() and not r.startswith("#")]


def worktree(root):
    """(where, [name, line, ...]) for each file git tracks or would add."""
    names = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").decode("utf-8", "replace")
    for name in sorted(set(filter(None, names.split("\0")))):
        path = root / name
        if path.is_symlink():
            yield name, [name, str(path.readlink())]
        elif path.is_file():
            yield name, [name, *text_of(path.read_bytes())]


def history(root, revs, allow_identities):
    """The same for every tag, blob, path and commit the revisions add."""
    for rev in revs:
        kind = "" if rev.startswith("^") or ".." in rev else git(root, "cat-file", "-t", rev).decode().strip()
        while kind == "tag":
            body = git(root, "cat-file", "tag", rev)
            yield f"tag {rev[:12]}", ["", *text_of(body)]
            target, kind = (body.split(b"\n", 2)[i].split(b" ", 1)[1].decode() for i in (0, 1))
            rev = target
        if kind == "blob":
            yield f"blob {rev[:12]}", ["", *text_of(git(root, "cat-file", "blob", rev))]
    for row in git(root, "rev-list", "--objects", *revs).decode("utf-8", "replace").splitlines():
        sha, _, path = row.partition(" ")
        if path and git(root, "cat-file", "-t", sha).strip() == b"blob":
            yield f"{path}@{sha[:12]}", [path, *text_of(git(root, "cat-file", "blob", sha))]
    # An object listing names a blob once, so a second path to the same content shows only here.
    names = git(root, "log", "-z", "--name-only", "--no-renames", "--diff-merges=separate", "--format=", *revs, "--")
    for name in sorted(set(filter(None, names.decode("utf-8", "replace").replace("\n", "").split("\0")))):
        yield f"path {name}", [name]
    for sha in git(root, "rev-list", *revs).decode().split():
        fields = "%B" if allow_identities else "%an <%ae>%n%cn <%ce>%n%B"
        lines = text_of(git(root, "show", "-s", f"--format={fields}", sha))
        if allow_identities:
            lines = [TRAILER_ADDRESS.sub("", line) if TRAILER.match(line) else line for line in lines]
        yield f"commit {sha[:12]}", ["", *lines]


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("root", nargs="?", default=Path(__file__).resolve().parent.parent, type=Path)
    parser.add_argument("--patterns", type=Path)
    parser.add_argument("--commits", metavar="REVS", nargs="+")
    parser.add_argument("--allow-identities", action="store_true")
    args = parser.parse_args()
    private = load_patterns(args.patterns or DEFAULT_PATTERNS, required=args.patterns is not None)
    texts = history(args.root, args.commits, args.allow_identities) if args.commits else worktree(args.root)
    count = 0
    for name, lines in texts:
        for number, line in enumerate(lines):
            for label in findings(line, private):
                print(f"{name}:{number or 'name'}: {label}")
                count += 1
    print(f"private-data check: {count} finding(s), {len(private)} private pattern(s)")
    return 1 if count else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, RuntimeError, re.error) as exc:
        print(f"check-private-data: {exc}", file=sys.stderr)
        sys.exit(2)
