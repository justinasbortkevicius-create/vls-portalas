import 'server-only';

// Monday API raktas laikomas tik serverio aplinkoje (MONDAY_API_TOKEN), į naršyklę nepatenka.
const API = 'https://api.monday.com/v2';

export const BOARDS = {
  timesheets: 5095927341,
  prefabTasks: 5095963718,
  nuolatiniai: 5109534636,
  rates: 5109532766,
} as const;

type ColVal = { id: string; text: string | null; linked_items?: { id: string; name: string; board?: { id: string } }[]; persons_and_teams?: { id: string; kind: string }[] };
export type MondayItem = { id: string; name: string; creator_id?: string; group?: { title: string }; column_values: ColVal[] };

export async function gql<T>(query: string, variables: Record<string, unknown>, fresh = false): Promise<T> {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN!, 'API-Version': '2025-04' },
    body: JSON.stringify({ query, variables }),
    // Ataskaitos: duomenys atnaujinami kas 5 min. Valandų pildymas ir rašymas: visada švieži.
    ...(fresh ? { cache: 'no-store' as const } : { next: { revalidate: 300 } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error('Monday API: ' + JSON.stringify(json.errors ?? json));
  return json.data as T;
}

const ITEM_FIELDS = `id name creator_id group { title } column_values(ids: $cols) { id text ... on BoardRelationValue { linked_items { id name board { id } } } ... on PeopleValue { persons_and_teams { id kind } } }`;

/** Visi lentos įrašai (puslapiais po 500). */
export async function boardItems(boardId: number, cols: string[], fresh = false): Promise<MondayItem[]> {
  const first = await gql<{ boards: { items_page: { cursor: string | null; items: MondayItem[] } }[] }>(
    `query($b:[ID!],$cols:[String!]){ boards(ids:$b){ items_page(limit:500){ cursor items{ ${ITEM_FIELDS} } } } }`,
    { b: [boardId], cols }, fresh,
  );
  let page = first.boards[0]?.items_page;
  const out = [...(page?.items ?? [])];
  while (page?.cursor) {
    const next = await gql<{ next_items_page: { cursor: string | null; items: MondayItem[] } }>(
      `query($c:String!,$cols:[String!]){ next_items_page(limit:500, cursor:$c){ cursor items{ ${ITEM_FIELDS} } } }`,
      { c: page.cursor, cols }, fresh,
    );
    page = next.next_items_page;
    out.push(...page.items);
  }
  return out;
}

export const personIds = (i: MondayItem, id: string) => (col(i, id)?.persons_and_teams ?? []).filter((p) => p.kind === 'person').map((p) => String(p.id));
export const col = (i: MondayItem, id: string) => i.column_values.find((c) => c.id === id);
export const txt = (i: MondayItem, id: string) => col(i, id)?.text ?? '';

export type MondayUser = { id: string; name: string; email: string };
export async function mondayUsers(): Promise<MondayUser[]> {
  const d = await gql<{ users: MondayUser[] }>(`query{ users(kind: non_guests, limit: 200){ id name email } }`, {});
  return d.users;
}

/** Monday vartotojas, kurio raktu jungiasi portalas (juo sukurti įrašai laikomi įvestais per portalą). */
export async function tokenUserId(): Promise<string> {
  const d = await gql<{ me: { id: string } }>(`query{ me{ id } }`, {});
  return String(d.me.id);
}
