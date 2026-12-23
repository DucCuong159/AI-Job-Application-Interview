import { describe, expect, it } from "vitest";
import { mapTaxonomyToScanIndustry } from "./taxonomy-industry-map";

describe("mapTaxonomyToScanIndustry", () => {
  it("maps IT product_management to PRODUCT and other IT disciplines to SOFTWARE_ENGINEERING", () => {
    expect(mapTaxonomyToScanIndustry("it", "product_management")).toBe("PRODUCT");
    expect(mapTaxonomyToScanIndustry("it", "software_engineering")).toBe("SOFTWARE_ENGINEERING");
    expect(mapTaxonomyToScanIndustry("it", null)).toBe("SOFTWARE_ENGINEERING");
  });

  it("maps remaining industry groups to matching scan IndustryType", () => {
    expect(mapTaxonomyToScanIndustry("marketing", "digital_growth")).toBe("MARKETING");
    expect(mapTaxonomyToScanIndustry("sales", "b2b_sales")).toBe("SALES");
    expect(mapTaxonomyToScanIndustry("finance", "fpa_corporate")).toBe("FINANCE");
    expect(mapTaxonomyToScanIndustry("hr", "talent_acquisition")).toBe("HR");
    expect(mapTaxonomyToScanIndustry("operations_cs", "operations_mgmt")).toBe("OPERATIONS");
    expect(mapTaxonomyToScanIndustry("logistics", "supply_chain")).toBe("OPERATIONS");
    expect(mapTaxonomyToScanIndustry("manufacturing", "production_qa")).toBe("OPERATIONS");
    expect(mapTaxonomyToScanIndustry("design", "product_design")).toBe("OTHER");
    expect(mapTaxonomyToScanIndustry("consulting", "management_ba")).toBe("OTHER");
    expect(mapTaxonomyToScanIndustry("unknown", null)).toBe("OTHER");
    expect(mapTaxonomyToScanIndustry(null, null)).toBe("OTHER");
  });
});
