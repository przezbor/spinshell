// sortierschluessel fuer benutzernamen: beginnt ein name mit einem nicht-buchstaben
// (z. b. _, ~, ^), wird ab dem ersten buchstaben sortiert, damit der nick alphabetisch
// unter seinem anfangsbuchstaben einsortiert wird; namen ohne buchstaben bleiben unveraendert.

export function userSortKey(nick: string): string {
  const firstLetter = nick.search(/\p{L}/u);
  return (firstLetter > 0 ? nick.slice(firstLetter) : nick).toLowerCase();
}

export function compareUserNicks(a: string, b: string): number {
  const keyA = userSortKey(a);
  const keyB = userSortKey(b);
  if (keyA < keyB) return -1;
  if (keyA > keyB) return 1;
  return 0;
}
