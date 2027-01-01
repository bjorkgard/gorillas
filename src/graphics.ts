// Which of the two looks the player chose, as kept in a cookie. Knows nothing about the page.

export type Graphics = 'modern' | 'old';

const DAYS = 400; // browsers keep no cookie longer

const saved = (cookies: string) => /(?:^|;\s*)graphics=(modern|old)(?:;|$)/.exec(cookies)?.[1] as Graphics | undefined;

export const isSaved = (cookies: string): boolean => saved(cookies) !== undefined;
export const readGraphics = (cookies: string): Graphics => saved(cookies) ?? 'modern';

export const graphicsCookie = (graphics: Graphics): string =>
  `graphics=${graphics}; Max-Age=${DAYS * 24 * 60 * 60}; Path=/; SameSite=Lax`;
