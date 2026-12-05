export function sortPeopleByName<T extends { display_name: string }>(people: readonly T[]): T[] {
  return [...people].sort((left, right) =>
    left.display_name.localeCompare(right.display_name, undefined, { sensitivity: "base" })
  );
}
