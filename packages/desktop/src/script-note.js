'use strict';
// How a script's text is read. Fountain gives the marks at the start of a line meanings of its own (# a section, > a transition,
// === a page break), so in a script only the marks inside a line are Markdown.
const { Facet } = require('@codemirror/state');
const { markdown, markdownLanguage } = require('@codemirror/lang-markdown');

const LINE_MARKS = ['ATXHeading', 'SetextHeading', 'Blockquote', 'BulletList', 'OrderedList', 'IndentedCode', 'FencedCode', 'HorizontalRule', 'HTMLBlock', 'LinkReference', 'Table', 'TaskList'];
/** Is the note in this state a script? */
const scriptNote = Facet.define({ combine: (values) => values.some(Boolean) });

const language = (script) => (script ? [scriptNote.of(true), markdown({ base: markdownLanguage, extensions: { remove: LINE_MARKS } })] : markdown({ base: markdownLanguage }));

module.exports = { language, scriptNote };
