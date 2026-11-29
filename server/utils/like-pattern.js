/** `%keyword%` for SQL LIKE, with the wildcard characters in the keyword escaped. */
export function likePattern(keyword) {
  return `%${String(keyword).replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}
