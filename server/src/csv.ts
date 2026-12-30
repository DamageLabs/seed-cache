/**
 * Read CSV text into rows of cells. Handles quoted cells, doubled quotes,
 * commas and line breaks inside quotes, either kind of line ending, and the
 * byte-order mark spreadsheets put at the start of a file.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let wasQuoted = false;
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const endCell = () => {
    row.push(wasQuoted ? cell : cell.trim());
    cell = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
      wasQuoted = true;
    } else if (char === ",") endCell();
    else if (char === "\n") endRow();
    else if (char === "\r") {
      if (source[index + 1] === "\n") index += 1;
      endRow();
    } else if (!wasQuoted || char?.trim() !== "") cell += char;
  }
  if (quoted) throw new Error("A quoted value is never closed");
  if (cell !== "" || wasQuoted || row.length > 0) endRow();
  return rows;
}

/** One cell, quoted when it has to be. */
export function csvCell(value: string): string {
  return /[",\r\n]/.test(value) || value !== value.trim()
    ? `"${value.replaceAll('"', '""')}"`
    : value;
}
