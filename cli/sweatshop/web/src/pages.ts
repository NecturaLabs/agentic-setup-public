// Many projects come in pages, for the rooms and the board alike: whole projects side by side, as many as there is room for.
import { type Agent, same } from "./state.js";

/** What one page has room for. */
export interface Room {
  robots: number;
  projects: number;
}

/** The most robots that the graphics card takes at once. */
export const MOST = 40;

/** So many robots that names stay apart. So many projects that their buttons share a line. */
export const roomFor = (width: number, height: number): Room => ({
  robots: Math.max(25, Math.min(MOST, Math.floor(width / 118) * Math.floor(height / 165))),
  projects: Math.max(4, Math.min(10, Math.floor(width / 190))),
});

/** Deals them out in their order. Only a project that is larger than a page goes on on the next one. */
export function pagesOf(agents: readonly Agent[], { robots, projects }: Room): Agent[][] {
  const crews = Map.groupBy(agents, ({ project }) => project);
  const pages: Agent[][] = [];
  let count = projects; // projects on the last page
  for (const crew of crews.values()) {
    for (let from = 0; from < crew.length; from += robots) {
      const part = crew.slice(from, from + robots);
      const last = pages.at(-1);
      if (last && count < projects && last.length + part.length <= robots) {
        last.push(...part);
        count += 1;
      } else {
        pages.push(part);
        count = 1;
      }
    }
  }
  return pages.length > 0 ? pages : [[]];
}

/** What is shown, and where that stands among all there is. */
export interface Paging {
  /** The robots of this page. */
  agents: Agent[];
  /** The projects that have a button, each with all of its robots. */
  projects: Map<string, number>;
  at: number;
  pages: Agent[][];
  /** Whether these are pages of the projects that were chosen, and not of all. */
  isOwn: boolean;
}

/** `names` are the projects that were chosen, none for all; `asked` is the page, from nought. */
export function paging(
  all: readonly Agent[],
  names: readonly string[],
  asked: number,
  room: Room,
): Paging {
  const isMine = ({ project }: Agent) =>
    names.length === 0 || names.some((name) => same(name, project));
  const every = pagesOf(all, room);
  const own = names.length > 0 ? pagesOf(all.filter(isMine), room) : every;
  const isOwn = names.length > 0 && own.length > 1;
  const isAsked = isOwn || names.length === 0;
  const pages = isOwn ? own : every;
  const home = Math.max(
    0,
    every.findIndex((page) => page.some(isMine)),
  );
  const at = isAsked ? Math.max(0, Math.min(pages.length - 1, asked)) : home;
  const sizes = new Map(
    [...Map.groupBy(all, ({ project }) => project)].map(([name, crew]) => [name, crew.length]),
  );
  const beside = new Set((every[isOwn ? home : at] ?? []).map(({ project }) => project));
  const projects = new Map(
    [...sizes].filter(
      ([project]) =>
        sizes.size <= room.projects ||
        beside.has(project) ||
        names.some((name) => same(name, project)),
    ),
  );
  for (const name of names) {
    if (![...projects.keys()].some((project) => same(project, name))) {
      projects.set(name, 0);
    }
  }
  return { agents: (isAsked ? pages[at] : own[0]) ?? [], projects, at, pages, isOwn };
}

/** The same with those who just left, each after whom it stood beside; `before` is who stood there, from left to right. */
export function keepPlaces(
  agents: readonly Agent[],
  before: readonly string[],
  gone: readonly Agent[],
): Agent[] {
  const all = [...agents];
  for (const one of gone.toSorted((a, b) => before.indexOf(a.id) - before.indexOf(b.id))) {
    const place = before.indexOf(one.id);
    const left = all.findLastIndex(
      ({ id, project }) =>
        project === one.project && before.includes(id) && before.indexOf(id) < place,
    );
    const first = all.findIndex(({ project }) => project === one.project);
    const next = all.findIndex(({ project }) => project.localeCompare(one.project) > 0);
    all.splice(left >= 0 ? left + 1 : first >= 0 ? first : next >= 0 ? next : all.length, 0, one);
  }
  return all;
}
