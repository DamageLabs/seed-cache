import { describe, expect, it } from "vitest";
import { csvCell, parseCsv } from "./csv.js";

describe("parseCsv", () => {
  it("reads rows and trims plain cells", () => {
    expect(parseCsv("a, b ,c\n1,2,3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("reads Windows line endings and a file with no final line break", () => {
    expect(parseCsv("a,b\r\n1,2\r\n3,4")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("keeps commas, quotes and line breaks inside a quoted cell", () => {
    expect(parseCsv('name,note\n"Bean, pole","said ""hello""\nthere"\n')).toEqual([
      ["name", "note"],
      ["Bean, pole", 'said "hello"\nthere'],
    ]);
  });

  it("keeps empty cells and blank lines", () => {
    expect(parseCsv('a,,c\n\n"",x\n')).toEqual([["a", "", "c"], [""], ["", "x"]]);
  });

  it("drops the byte-order mark a spreadsheet adds", () => {
    expect(parseCsv("\ufeffcrop,variety\n")).toEqual([["crop", "variety"]]);
  });

  it("reads nothing from an empty file", () => {
    expect(parseCsv("")).toEqual([]);
  });

  it("refuses a quote that is never closed", () => {
    expect(() => parseCsv('a,b\n"open,2\n')).toThrow("A quoted value is never closed");
  });
});

describe("csvCell", () => {
  it("quotes only when needed, and reads back the same", () => {
    expect(csvCell("Okra")).toBe("Okra");
    expect(csvCell("Bean, pole")).toBe('"Bean, pole"');
    expect(csvCell('5" pot')).toBe('"5"" pot"');
    for (const value of ["Okra", "Bean, pole", '5" pot', "two\nlines", " padded "]) {
      expect(parseCsv(`${csvCell(value)},x`)[0]?.[0]).toBe(value);
    }
  });
});
