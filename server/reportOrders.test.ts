import { describe, expect, it } from "vitest";
import { getUpiInfo, normalizeUtr, parseAmountMinor, validateReportPdf } from "./reportOrders";

const pdf = (extra = 20) => Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(extra, 1)]);

describe("report order helpers", () => {
  it("parses rupee amounts into paise and rejects bad values", () => {
    expect(parseAmountMinor("499")).toBe(49900);
    expect(parseAmountMinor("499.5")).toBe(49950);
    for (const bad of ["0", "-5", "abc", "1e5", "12.345", "", "99999999"]) expect(parseAmountMinor(bad)).toBeNull();
  });
  it("normalises UTR references", () => {
    expect(normalizeUtr(" 4123abc98765 ")).toBe("4123ABC98765");
    for (const bad of ["short", "has space 12345", "x".repeat(31), "abc-12345678"]) expect(normalizeUtr(bad)).toBeNull();
  });
  it("only accepts real PDFs within the size limit", () => {
    expect(validateReportPdf(pdf(), "report.pdf")).toBeNull();
    expect(validateReportPdf(Buffer.from("not a pdf at all"), "report.pdf")).not.toBeNull();
    expect(validateReportPdf(pdf(), "report.exe")).not.toBeNull();
    expect(validateReportPdf(pdf(), "../report.pdf")).not.toBeNull();
    expect(validateReportPdf(pdf(5 * 1024 * 1024), "report.pdf")).not.toBeNull();
    expect(validateReportPdf(Buffer.alloc(0), "report.pdf")).not.toBeNull();
  });
  it("exposes a UPI ID only when it is well formed", () => {
    expect(getUpiInfo({ REPORT_UPI_ID: "shop@okbank", REPORT_UPI_NAME: "AVIRA" } as NodeJS.ProcessEnv)).toEqual({ configured: true, upiId: "shop@okbank", upiName: "AVIRA" });
    expect(getUpiInfo({ REPORT_UPI_ID: "not a upi id" } as NodeJS.ProcessEnv).configured).toBe(false);
    expect(getUpiInfo({} as NodeJS.ProcessEnv).configured).toBe(false);
  });
});
