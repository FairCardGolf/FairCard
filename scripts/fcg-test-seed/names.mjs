/**
 * 40 fictional but realistic golfer names.
 * Last names get " (TEST)" suffix at insert time so Hub lists mark them as test data.
 */
export const SEED_GOLFER_NAMES = [
  { first: "James", last: "Mitchell" },
  { first: "Robert", last: "Hayes" },
  { first: "Michael", last: "Turner" },
  { first: "William", last: "Brooks" },
  { first: "David", last: "Coleman" },
  { first: "Richard", last: "Foster" },
  { first: "Joseph", last: "Bennett" },
  { first: "Thomas", last: "Griffin" },
  { first: "Charles", last: "Murphy" },
  { first: "Christopher", last: "Sullivan" },
  { first: "Daniel", last: "Walsh" },
  { first: "Matthew", last: "Reynolds" },
  { first: "Anthony", last: "Crawford" },
  { first: "Mark", last: "Patterson" },
  { first: "Donald", last: "Hughes" },
  { first: "Steven", last: "Fleming" },
  { first: "Paul", last: "Davidson" },
  { first: "Andrew", last: "Palmer" },
  { first: "Joshua", last: "McKenzie" },
  { first: "Kenneth", last: "Barrett" },
  { first: "Kevin", last: "Nichols" },
  { first: "Brian", last: "Hoffman" },
  { first: "George", last: "Larson" },
  { first: "Timothy", last: "Owens" },
  { first: "Ronald", last: "Jennings" },
  { first: "Edward", last: "Pratt" },
  { first: "Jason", last: "Keller" },
  { first: "Jeffrey", last: "Norman" },
  { first: "Ryan", last: "Bishop" },
  { first: "Jacob", last: "Hampton" },
  { first: "Gary", last: "Farrell" },
  { first: "Nicholas", last: "Quinn" },
  { first: "Eric", last: "Sanders" },
  { first: "Jonathan", last: "Blake" },
  { first: "Stephen", last: "Doyle" },
  { first: "Larry", last: "Pearce" },
  { first: "Justin", last: "Vaughn" },
  { first: "Scott", last: "Hendricks" },
  { first: "Brandon", last: "Caldwell" },
  { first: "Benjamin", last: "Rowe" },
].map((row) => ({
  first: row.first.trim(),
  last: row.last.trim(),
}));

if (SEED_GOLFER_NAMES.length !== 40) {
  throw new Error(`Expected 40 seed names, got ${SEED_GOLFER_NAMES.length}`);
}
