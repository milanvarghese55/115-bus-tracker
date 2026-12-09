import { describe, expect, it } from "vitest";
import { CsvParser, parseCsv } from "./csv.ts";

describe("parseCsv", () => {
  it("reads a header and rows", () => {
    const rows = parseCsv("stop_id,stop_name\n103381,Enfield\n103431,Maynooth University\n");
    expect(rows).toEqual([
      { stop_id: "103381", stop_name: "Enfield" },
      { stop_id: "103431", stop_name: "Maynooth University" },
    ]);
  });

  it("keeps commas and escaped quotes inside quoted fields", () => {
    const rows = parseCsv('id,name\n1,"O\'Casey, Bridge"\n2,"Say ""hello"""\n');
    expect(rows[0]).toEqual({ id: "1", name: "O'Casey, Bridge" });
    expect(rows[1]).toEqual({ id: "2", name: 'Say "hello"' });
  });

  it("strips a UTF-8 BOM and ignores a trailing blank line", () => {
    const rows = parseCsv("\uFEFFid,name\n1,Enfield\n");
    expect(rows).toEqual([{ id: "1", name: "Enfield" }]);
  });

  it("accepts CRLF and empty fields", () => {
    const rows = parseCsv("a,b,c\r\n1,,3\r\n");
    expect(rows).toEqual([{ a: "1", b: "", c: "3" }]);
  });

  it("survives a chunk boundary in the middle of an escaped quote", () => {
    const rows: Record<string, string>[] = [];
    const parser = new CsvParser((row) => rows.push(row));
    parser.push('id,name\n1,"Say ""');
    parser.push('hello"""\n');
    parser.end();
    expect(rows).toEqual([{ id: "1", name: 'Say "hello"' }]);
  });
});
