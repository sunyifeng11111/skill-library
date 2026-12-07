function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase();
}

/** Each word may match anywhere in the skill's name or description. */
export function skillSearchMatcher(query: string) {
  const words = normalize(query).trim().split(/\s+/u).filter(Boolean);
  return (skill: { name: string; description: string | null }): boolean => {
    if (!words.length) return true;
    const text = normalize(`${skill.name}\n${skill.description ?? ""}`);
    return words.every((word) => text.includes(word));
  };
}
