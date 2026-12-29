// The skills of a conversation and what defines a session's role (spec 2026-12-29-session-skill-tag): names, where
// each comes from, times and counts only, never a skill's content or its path.

/** Where a skill comes from: the person's own, the project's, a plugin's, or Claude Code's. */
export type SkillOrigin = 'user' | 'project' | 'plugin' | 'builtin';

/** One skill loaded in the conversation. */
export type SkillUse = {
  /** Full name, as Claude Code records it (`coordinator`, `superpowers:brainstorming`). */
  name: string;
  /** Absent when the transcript does not say. */
  origin?: SkillOrigin;
  /** When it was first loaded (ISO time). */
  firstAt: string;
  /** How many times the person called it. */
  you: number;
  /** How many times Claude loaded it by itself (the Skill tool). */
  claude: number;
};

/** The main tag of a session: the agent it was started with, else the first skill the person called. */
export type SessionRole = { kind: 'agent' | 'skill'; name: string; origin?: SkillOrigin };

/** The name without its plugin or folder: `superpowers:brainstorming` → `brainstorming`. */
export const shortSkillName = (name: string): string => name.slice(name.lastIndexOf(':') + 1) || name;

/** A skill's name, as read from a file. */
export const isSkillName = (v: unknown): v is string => typeof v === 'string' && v.length <= 100 && /^[\p{L}\p{N}][\p{L}\p{N}_.:/-]*$/u.test(v);

/** An agent name for `claude --agent` (the start template rule, startTemplates.isTemplateName); 129: `plugin:name`, 64 each. */
export const isAgentName = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_:-]{0,128}$/.test(v);

/** At most this many different skills are kept and sent per session. */
export const MAX_SKILLS = 30;
