'use strict';
// The project page's rail. Plain values; moved out of src/plugin.js unchanged (phase 3 of the shared core split).
// The project page's left rail, top to bottom, in the order a book is made: plan, organise, build the world, write it out.
// The New button always comes after these. [key, icon, label, tooltip]
const DESK_RAIL = [
  ['outline', 'list-tree', 'Outline', 'Open the outline'],
  ['organizer', 'table', 'Organizer', 'Open the organizer'],
  ['wiki', 'users', 'Wiki', 'Open the wiki'],
  ['timeline', 'clock', 'Timeline', 'Open the timeline'],
  ['corkboard', 'layout-grid', 'Corkboard', 'Open the corkboard'],
  ['manuscript', 'book-open', 'Manuscript', 'Open the manuscript'],
];

module.exports = { DESK_RAIL };
