import { test } from "node:test";
import assert from "node:assert/strict";
import { elapsed, rank, csvCell } from "../src/utils/game.js";
test("Rank on points, elapsed then penalties with shared places", () => {
  const entry = (id, score, time, penalty) => ({
    team_id: id,
    score,
    session: {
      started_at: new Date(1).toISOString(),
      finished_at: new Date(time * 1000 + 1).toISOString(),
      duration_seconds: 600,
    },
    penalty,
  });
  const teams = [
    entry("B", 500, 300, 4),
    entry("A", 500, 300, 4),
    entry("C", 400, 200, 0),
    entry("D", 500, 350, 1),
    entry("E", 500, 300, 6),
  ];
  assert.deepEqual(
    rank(teams).map((r) => [r.team_id, r.rank]),
    [
      ["A", 1],
      ["B", 1],
      ["E", 3],
      ["D", 4],
      ["C", 5],
    ],
  );
  assert.equal(
    elapsed(
      { started_at: new Date(1).toISOString(), duration_seconds: 600 },
      900001,
    ),
    600,
  );
});
test("CSV guards formulas and escapes quotes", () => {
  for (const v of ["=CMD()", "  +1", " -1", "@SUM(A)", "\tA"])
    assert.equal(csvCell(v)[1], "'");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
