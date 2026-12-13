import { describe, expect, it } from 'vitest';
import { clickedLines, findAnchorPosition, normalizeText } from '../src/features/clickEdit/clickLogic';

const note = (text: string) => {
	const lines = text.split('\n');
	return { lineCount: () => lines.length, getLine: (n: number) => lines[n] };
};
const doc = note('# Title\n\nFirst paragraph that\ncontinues here with a word.\n\n- one\n- two\n- three');

describe('click to edit: cursor placement', () => {
	it('uses the clicked block\'s line, on the double-clicked word if it\'s there', () => {
		expect(findAnchorPosition(doc, { line: 2, lastLine: 3, blockText: '', selectedText: 'word' })).toEqual({ line: 3, ch: 22 });
		expect(findAnchorPosition(doc, { line: 2, lastLine: 3, blockText: '', selectedText: 'missing' })).toEqual({ line: 2, ch: 0 });
		expect(findAnchorPosition(doc, { line: 99, lastLine: 120, blockText: '', selectedText: '' })).toEqual({ line: 7, ch: 0 });
	});

	it('falls back to matching the text when the line isn\'t known', () => {
		expect(findAnchorPosition(doc, { line: null, lastLine: null, blockText: '', selectedText: 'Three' })).toEqual({ line: 7, ch: 2 });
		expect(findAnchorPosition(doc, { line: null, lastLine: null, blockText: 'First paragraph that continues here with a word.', selectedText: '' })).toEqual({ line: 2, ch: 0 });
		expect(findAnchorPosition(doc, { line: null, lastLine: null, blockText: '', selectedText: '' })).toBeNull();
	});

	it('works out the clicked lines, counting list items from the start of the list', () => {
		expect(clickedLines({ lineStart: 5, lineEnd: 7 }, '2')).toEqual({ line: 7, lastLine: 7 });
		expect(clickedLines({ lineStart: 5, lineEnd: 7 }, null)).toEqual({ line: 5, lastLine: 7 });
		expect(clickedLines({ lineStart: 5, lineEnd: 7 }, '9')).toEqual({ line: 7, lastLine: 7 });
		expect(clickedLines(null, '1')).toEqual({ line: null, lastLine: null });
		expect(normalizeText('  a \n b ')).toBe('a b');
	});
});
