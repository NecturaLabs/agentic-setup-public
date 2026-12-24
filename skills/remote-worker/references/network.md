# The network between the two machines

**Recommend Tailscale, and use it unless the owner chooses otherwise.** It encrypts everything, works from anywhere without opening a port on the router,
gives the machine a stable name, and every agent app here works over it.

| Option | When | What to know |
|---|---|---|
| **Tailscale (recommended)** | The default, at home, on the road or with a VPS | Below |
| WireGuard or another VPN | The owner already runs one | Give `--from` its address range. T3 Code needs https there, or its SSH environment |
| LAN only | Both machines always sit on the same trusted network | Give `--from` the LAN's range and the machine a fixed address. It stops working away from home |
| Public SSH | A VPS, and the owner declines a VPN | Keys only, root login off, `--from` a fixed address where there is one. Open port 22 and nothing else |

Whatever the choice, only SSH has to be reachable. An agent's own server port (T3 Code's 3773, a Codex app server) never answers on the open internet.

## Tailscale

Both machines join the owner's tailnet: install Tailscale from its own package repository and run `sudo tailscale up`. The owner signs in through the link it prints. Then:

- **Use the name.** With MagicDNS on, `tailscale status --json | jq -r .Self.DNSName` gives `<machine>.<tailnet>.ts.net`. It goes into `REMOTE_HOST`, the SSH alias and the T3 Code link.
- **Turn off key expiry for the other machine.** Keys last 180 days by default, and the machine then drops off the tailnet. The owner does it in the admin console:
  Machines, the machine's menu, Disable key expiry. `tailscale status --json | jq .Self.KeyExpiry` there shows the date until then.
- **Open the firewall for the tailnet only,** for example `ufw allow in on tailscale0` with incoming denied by default. Before turning a firewall on, allow the SSH access that is in use now.
- **Keep ordinary SSH.** The script and the apps use sshd with a key. Tailscale SSH takes over port 22 on the tailnet, and its default check mode asks for a browser login, which stops an agent.
- **`--from 100.64.0.0/10`** in the account setup accepts logins from tailnet addresses only.
- Everyone on the tailnet can reach the open ports. Where other people share it, limit them to the owner's devices in the tailnet's access rules.

## The SSH alias

Once the account exists (`setup.md`, step 1). The desktop apps read `~/.ssh/config` on this computer, so give the account one entry there, whatever the network. Its name must differ
from the machine's own, or the entry's key would also be forced on the administrator's logins:

```
Host worker-agent
  HostName worker.<tailnet>.ts.net
  User agent
  IdentityFile ~/.ssh/id_worker
  IdentitiesOnly yes
```

`ssh worker-agent true` must work in a terminal before an app is pointed at it. The first connection shows the machine's host key: compare it with
`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` run on that machine.
