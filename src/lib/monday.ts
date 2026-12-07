import 'server-only';

// Monday API raktas laikomas tik serverio aplinkoje (MONDAY_API_TOKEN), į naršyklę nepatenka.
const API = 'https://api.monday.com/v2';

export const BOARDS = {
  timesheets: 5095927341,
  prefabTasks: 5095963718,
  nuolatiniai: 5109534636,
  rates: 5109532766,
} as const;

type ColVal = { id: string; text: string | null; linked_items?: { id: string; name: string; board?: { id: string } }[] };
export type MondayItem = { id: string; name: string; group?: { title: string }; column_values: ColVal[] };

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.MONDAY_API_TOKEN!, 'API-Version': '2025-04' },
    body: JSON.stringify({ query, variables }),
    next: { revalidate: 300 }, // duomenys atnaujinami ne rečiau kaip kas 5 min.
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error('Monday API: ' + JSON.stringify(json.errors ?? json));
  return json.data as T;
}

const ITEM_FIELDS = `id name group { title } column_values(ids: $cols) { id text ... on BoardRelationValue { linked_items { id name board { id } } } }`;

/** Visi lentos įrašai (puslapiais po 500). */
export async function boardItems(boardId: number, cols: string[]): Promise<MondayItem[]> {
  const first = await gql<{ boards: { items_page: { cursor: string | null; items: MondayItem[] } }[] }>(
    `query($b:[ID!],$cols:[String!]){ boards(ids:$b){ items_page(limit:500){ cursor items{ ${ITEM_FIELDS} } } } }`,
    { b: [boardId], cols },
  );
  let page = first.boards[0]?.items_page;
  const out = [...(page?.items ?? [])];
  while (page?.cursor) {
    const next = await gql<{ next_items_page: { cursor: string | null; items: MondayItem[] } }>(
      `query($c:String!,$cols:[String!]){ next_items_page(limit:500, cursor:$c){ cursor items{ ${ITEM_FIELDS} } } }`,
      { c: page.cursor, cols },
    );
    page = next.next_items_page;
    out.push(...page.items);
  }
  return out;
}

export const col = (i: MondayItem, id: string) => i.column_values.find((c) => c.id === id);
export const txt = (i: MondayItem, id: string) => col(i, id)?.text ?? '';
