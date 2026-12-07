import { describe, expect, it } from "vitest";
import { checkContentIntegrity } from "../scripts/contentCheck";
describe("content integrity check", () => it("reports each mismatch without mutation", () => {
 const input={contentSlugs:["a","orphan"],packageTestSlugs:["a","missing"],publishedTestSlugs:["a","no-content"],catalogueTestSlugs:["a"]};
 expect(checkContentIntegrity(input)).toEqual({contentWithoutCatalogue:["orphan"],packageTestsWithoutCatalogue:["missing"],publishedWithoutContent:["no-content"]});
 expect(input).toEqual({contentSlugs:["a","orphan"],packageTestSlugs:["a","missing"],publishedTestSlugs:["a","no-content"],catalogueTestSlugs:["a"]});
}));
