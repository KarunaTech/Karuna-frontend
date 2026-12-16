// How much seed data to build. The app gets the full demo data set; unit tests switch to the small, fixed one so their
// expectations (counts, free slots) stay stable.
export type SeedVolume = 'demo' | 'lean';

let volume: SeedVolume = 'demo';

export const seedVolume = (): SeedVolume => volume;

export function setSeedVolume(v: SeedVolume): void {
  volume = v;
}
