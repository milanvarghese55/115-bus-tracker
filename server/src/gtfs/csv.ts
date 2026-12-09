/**
 * A small RFC 4180 reader. GTFS is CSV, and stop names occasionally contain
 * commas and quotes, so splitting on commas is not enough.
 */
export class CsvParser {
  private header: string[] | null = null;
  private field = "";
  private row: string[] = [];
  private inQuotes = false;
  /** The previous character was a quote that might close the field or escape another quote. */
  private queuedQuote = false;

  constructor(private readonly onRecord: (row: Record<string, string>) => void) {}

  push(chunk: string): void {
    for (let i = 0; i < chunk.length; i += 1) {
      this.pushChar(chunk[i]);
    }
  }

  end(): void {
    if (this.queuedQuote) {
      this.queuedQuote = false;
      this.inQuotes = false;
    }
    if (this.field.length > 0 || this.row.length > 0) {
      this.finishRow();
    }
  }

  private pushChar(char: string): void {
    if (this.queuedQuote) {
      this.queuedQuote = false;
      if (char === '"') {
        this.field += '"';
        return;
      }
      this.inQuotes = false;
    }

    if (this.inQuotes) {
      if (char === '"') {
        this.queuedQuote = true;
      } else {
        this.field += char;
      }
      return;
    }

    if (char === '"') {
      this.inQuotes = true;
    } else if (char === ",") {
      this.row.push(this.field);
      this.field = "";
    } else if (char === "\n") {
      this.finishRow();
    } else if (char !== "\r") {
      this.field += char;
    }
  }

  private finishRow(): void {
    this.row.push(this.field);
    this.field = "";
    const cells = this.row;
    this.row = [];
    if (cells.every((cell) => cell === "")) return;

    if (!this.header) {
      if (cells[0]?.charCodeAt(0) === 0xfeff) {
        cells[0] = cells[0].slice(1);
      }
      this.header = cells;
      return;
    }

    const record: Record<string, string> = {};
    this.header.forEach((key, index) => {
      record[key] = cells[index] ?? "";
    });
    this.onRecord(record);
  }
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: Record<string, string>[] = [];
  const parser = new CsvParser((row) => rows.push(row));
  parser.push(text);
  parser.end();
  return rows;
}

export function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function toCsv(header: string[], rows: string[][]): string {
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  return `${lines.join("\n")}\n`;
}
