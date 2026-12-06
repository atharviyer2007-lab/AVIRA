export async function notifyOwner(_input: { title: string; content: string }): Promise<boolean> {
  // Owner notifications are intentionally disabled in the recovered preview.
  return false;
}
