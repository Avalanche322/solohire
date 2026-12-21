// The part of RFC 9309 we need: the rules for every crawler ("*"), where the
// longest matching path wins and Allow wins a tie.

type Rule = { allow: boolean; path: string };

export function parseRobots(text: string): Rule[] {
  const rules: Rule[] = [];
  let applies = false;
  let readingAgents = false;
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line);
    if (!match) continue;
    const name = match[1].toLowerCase();
    const value = match[2].trim();
    if (name === "user-agent") {
      if (!readingAgents) applies = false;
      readingAgents = true;
      if (value === "*") applies = true;
    } else if (name === "allow" || name === "disallow") {
      readingAgents = false;
      if (applies && value) rules.push({ allow: name === "allow", path: value });
    }
  }
  return rules;
}

const matches = (pattern: string, path: string) => {
  const source = pattern.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${source.endsWith("$") ? source : source.replace(/\$/g, "\\$")}`).test(path);
};

export function robotsAllow(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!matches(rule.path, path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best?.allow ?? true;
}
