/** Keep short bound nouns with the preceding word, without changing stored titles. */
export function formatHeadline(title: string): string {
  return title.replace(/([가-힣]) (?=(?:데|수)(?:\s|$))/gu, "$1\u00a0");
}

export function formatPublicationDate(publicationDateKst: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(publicationDateKst);

  if (!match) {
    return publicationDateKst;
  }

  const [, year, month, day] = match;
  return `${Number(year)}년 ${Number(month)}월 ${Number(day)}일`;
}

export function getCitationNumbers(
  sourceIds: readonly string[],
  sourceOrder: readonly string[],
): number[] {
  const orderById = new Map(
    sourceOrder.map((sourceId, index) => [sourceId, index + 1]),
  );

  return Array.from(
    new Set(
      sourceIds.flatMap((sourceId) => {
        const number = orderById.get(sourceId);
        return number === undefined ? [] : [number];
      }),
    ),
  ).sort((left, right) => left - right);
}
