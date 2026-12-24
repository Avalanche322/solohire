import { expect, it } from "vitest";

import { speedAt } from "@/app/applications/edge-scroll";

it("the board scrolls only near its sides, faster the closer the card is", () => {
  const at = (x: number) => speedAt(x, 200, 1200);
  expect([at(700), at(330), at(1070)]).toEqual([0, 0, 0]);
  expect(at(1180)).toBeGreaterThan(at(1110));
  expect(at(1110)).toBeGreaterThan(0);
  expect(at(220)).toBeLessThan(0);
  // Past the side it stays at full speed.
  expect(at(1300)).toBe(at(1200));
  expect(at(100)).toBe(-at(1300));
});
