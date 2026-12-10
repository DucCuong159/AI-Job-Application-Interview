import { describe, expect, it } from "vitest";
import { evaluateRecruiterTips, evaluateSearchability } from "../ats-diagnostics";

const STRONG_EN_CV = [
  "Alex Nguyen | Frontend Engineer",
  "alex@example.com | +84 912 345 678 | Hanoi, Vietnam | https://linkedin.com/in/alex",
  "",
  "SUMMARY",
  "Frontend Engineer with 3 years of experience building React and TypeScript web applications.",
  "",
  "SKILLS",
  "React.js, TypeScript, Next.js, Tailwind CSS, Docker, Agile, Scrum",
  "",
  "WORK EXPERIENCE",
  "Frontend Engineer | Acme Corp | 05/2023 - Present",
  "- Reduced bundle size by 35% and improved LCP by 40% across 200k monthly users.",
  "- Built 12 reusable UI modules and mentored 4 junior engineers.",
  "- Automated CI/CD checks cutting release time from 2 hours to 15 minutes.",
  "- Refactored state layer saving 20% memory footprint.",
  "- Delivered 8 enterprise releases with 99.9% uptime.",
  "",
  "EDUCATION",
  "B.S. in Computer Science, Hanoi University of Science and Technology (2019 - 2023)"
].join("\n");

const VIETNAMESE_CV = [
  "Nguyễn Minh Anh",
  "minhanh@example.vn | 0901234567 | TP. Hồ Chí Minh | github.com/minhanh",
  "",
  "MỤC TIÊU NGHỀ NGHIỆP",
  "Kỹ sư phần mềm với 3 năm kinh nghiệm phát triển ứng dụng web ReactJS và Node.js.",
  "",
  "KINH NGHIỆM LÀM VIỆC",
  "Lập trình viên Frontend | Công ty TechVN | 04/2022 - Hiện tại",
  "- Tối ưu tốc độ tải trang giảm 45% thời gian phản hồi.",
  "- Xây dựng 10 màn hình quản trị phục vụ 50.000 người dùng.",
  "",
  "HỌC VẤN",
  "Đại học Bách Khoa TP.HCM (2018 - 2022)"
].join("\n");

describe("evaluateSearchability", () => {
  it("matches bilingual EN <-> VI job title equivalents like Lập trình viên Frontend <-> Frontend Engineer", () => {
    const enTitleVsEnEngineerCv = evaluateSearchability({
      cvText: STRONG_EN_CV,
      jdText: "Tuyển dụng Lập trình viên Frontend ReactJS và TypeScript.",
      jobTitle: "Lập trình viên Frontend"
    });
    const titleCheck = enTitleVsEnEngineerCv.checks.find((c) => c.id === "job_title");
    expect(titleCheck?.status).toBe("pass");
    expect(titleCheck?.summary).toContain("frontend engineer");

    const viCvVsEnTitle = evaluateSearchability({
      cvText: VIETNAMESE_CV,
      jdText: "Looking for Senior Frontend Engineer to build React apps.",
      jobTitle: "Senior Frontend Engineer"
    });
    expect(viCvVsEnTitle.checks.find((c) => c.id === "job_title")?.status).toBe("pass");

    const mismatchedRole = evaluateSearchability({
      cvText: STRONG_EN_CV,
      jdText: "Hiring a Backend Engineer with Go and Kafka.",
      jobTitle: "Backend Engineer"
    });
    expect(mismatchedRole.checks.find((c) => c.id === "job_title")?.status).toBe("fail");

    // Multi-industry EN <-> VI job title matching
    expect(
      evaluateSearchability({
        cvText: "Summary: Experienced Marketing Specialist running paid campaigns and CRO.",
        jdText: "Tuyển Chuyên viên Marketing.",
        jobTitle: "Chuyên viên Marketing"
      }).checks.find((c) => c.id === "job_title")?.status
    ).toBe("pass");

    expect(
      evaluateSearchability({
        cvText: "Kinh nghiệm 3 năm làm Kế toán tổng hợp tại doanh nghiệp sản xuất.",
        jdText: "Looking for Senior General Accountant.",
        jobTitle: "Senior General Accountant"
      }).checks.find((c) => c.id === "job_title")?.status
    ).toBe("pass");

    expect(
      evaluateSearchability({
        cvText: "Nhân viên Kinh doanh B2B đạt 125% KPI doanh số.",
        jdText: "Hiring B2B Sales Executive.",
        jobTitle: "Sales Executive"
      }).checks.find((c) => c.id === "job_title")?.status
    ).toBe("pass");

    expect(
      evaluateSearchability({
        cvText: "Product Manager scaling SaaS onboarding and OKRs.",
        jdText: "Tuyển Quản lý sản phẩm SaaS.",
        jobTitle: "Quản lý sản phẩm"
      }).checks.find((c) => c.id === "job_title")?.status
    ).toBe("pass");

    expect(
      evaluateSearchability({
        cvText: "Supply Chain Specialist managing ERP inventory.",
        jdText: "Tuyển Chuyên viên Chuỗi cung ứng.",
        jobTitle: "Chuyên viên Chuỗi cung ứng"
      }).checks.find((c) => c.id === "job_title")?.status
    ).toBe("pass");

    // AI-provided jobTitleAliases for domain-specific titles outside static dictionary
    expect(
      evaluateSearchability({
        cvText: "Summary: Government Affairs Specialist working with ministries.",
        jdText: "Tuyển Chuyên viên Quan hệ Chính phủ.",
        jobTitle: "Chuyên viên Quan hệ Chính phủ",
        jobTitleAliases: ["Government Affairs Specialist", "Public Policy Specialist"]
      }).checks.find((c) => c.id === "job_title")?.status
    ).toBe("pass");
  });

  it("evaluates all 7 searchability checks including Seniority and Certs & Languages", () => {
    const report = evaluateSearchability({
      cvText: STRONG_EN_CV,
      jdText: "Looking for Senior Frontend Developer with React experience. Bachelor's degree required.",
      jobTitle: "Senior Frontend Developer"
    });

    expect(report.totalCount).toBe(7);
    const contact = report.checks.find((c) => c.id === "contact");
    const sections = report.checks.find((c) => c.id === "sections");
    const title = report.checks.find((c) => c.id === "job_title");
    const seniority = report.checks.find((c) => c.id === "seniority");
    const dates = report.checks.find((c) => c.id === "dates");
    const education = report.checks.find((c) => c.id === "education");
    const certs = report.checks.find((c) => c.id === "certifications_languages");

    expect(contact?.status).toBe("pass");
    expect(sections?.status).toBe("pass");
    expect(title?.status).toBe("pass");
    expect(seniority?.status).toBe("fail"); // JD asks Senior, CV has 3 yrs without Senior title
    expect(dates?.status).toBe("pass");
    expect(education?.status).toBe("pass");
    expect(certs?.status).toBe("pass");
  });

  it("flags missing required certifications/languages when JD requires IELTS or AWS", () => {
    const missingCerts = evaluateSearchability({
      cvText: STRONG_EN_CV,
      jdText: "Requirements: AWS Certified Solutions Architect and IELTS 6.5+ required.",
      jobTitle: "Frontend Engineer"
    });
    const certsCheck = missingCerts.checks.find((c) => c.id === "certifications_languages");
    expect(certsCheck?.status).toBe("fail");
    expect(certsCheck?.summary.toLowerCase()).toContain("aws");

    const hasCerts = evaluateSearchability({
      cvText: `${STRONG_EN_CV}\nCERTIFICATIONS\nAWS Certified Solutions Architect | IELTS 7.0`,
      jdText: "Requirements: AWS Certified Solutions Architect and IELTS 6.5+ required.",
      jobTitle: "Frontend Engineer"
    });
    expect(
      hasCerts.checks.find((c) => c.id === "certifications_languages")?.status
    ).toBe("pass");
  });

  it("converts and matches English certificates via CEFR equivalence across IELTS, TOEIC, VSTEP, APTIS, and TOEFL", () => {
    // VSTEP B2 (CEFR B2) satisfies JD asking TOEIC 600 (CEFR B1) or TOEIC without score
    const vstepVsToeic = evaluateSearchability({
      cvText: `${STRONG_EN_CV}\nCERTIFICATIONS\nEnglish: B2 Level (VSTEP Certificate) | 2024`,
      jdText: "Yêu cầu: Có chứng chỉ tiếng Anh TOEIC 600+ hoặc tương đương.",
      jobTitle: "Frontend Engineer"
    });
    const vstepCheck = vstepVsToeic.checks.find((c) => c.id === "certifications_languages");
    expect(vstepCheck?.status).toBe("pass");
    expect(vstepCheck?.summary).toContain("CEFR");

    // Aptis B2 satisfies IELTS 6.0 (CEFR B2)
    const aptisVsIelts = evaluateSearchability({
      cvText: `${STRONG_EN_CV}\nLANGUAGES\nAptis B2 English`,
      jdText: "Requirements: IELTS 6.0 or equivalent.",
      jobTitle: "Frontend Engineer"
    });
    expect(
      aptisVsIelts.checks.find((c) => c.id === "certifications_languages")?.status
    ).toBe("pass");

    // VSTEP B1 (CEFR B1) is below IELTS 7.0 (CEFR C1) -> fail
    const b1VsIelts7 = evaluateSearchability({
      cvText: `${STRONG_EN_CV}\nLANGUAGES\nVSTEP B1`,
      jdText: "Requirements: IELTS 7.0 required.",
      jobTitle: "Frontend Engineer"
    });
    expect(
      b1VsIelts7.checks.find((c) => c.id === "certifications_languages")?.status
    ).toBe("fail");
  });

  it("detects Vietnamese section headings, contact info, and Vietnamese date ranges", () => {
    const report = evaluateSearchability({
      cvText: VIETNAMESE_CV,
      jdText: "Tuyển Lập trình viên Frontend có kinh nghiệm ReactJS.",
      jobTitle: "Lập trình viên Frontend"
    });

    expect(report.checks.find((c) => c.id === "contact")?.status).toBe("pass");
    expect(report.checks.find((c) => c.id === "sections")?.status).toBe("pass");
    expect(report.checks.find((c) => c.id === "job_title")?.status).toBe("pass");
    expect(report.checks.find((c) => c.id === "dates")?.status).toBe("pass");
    expect(report.checks.find((c) => c.id === "education")?.status).toBe("pass");
  });
});

describe("evaluateRecruiterTips", () => {
  it("evaluates all 8 recruiter tips including Career Gap and Spelling & Punctuation", () => {
    const report = evaluateRecruiterTips({
      cvText: STRONG_EN_CV,
      jdText: "Seeking an engineer with 3+ years of experience in Frontend systems."
    });

    expect(report.totalCount).toBe(8);
    expect(report.items.find((i) => i.id === "summary")?.status).toBe("pass");
    expect(report.items.find((i) => i.id === "job_level")?.status).toBe("pass");
    expect(report.items.find((i) => i.id === "measurable_results")?.status).toBe("pass");
    expect(report.items.find((i) => i.id === "resume_tone")?.status).toBe("pass");
    expect(report.items.find((i) => i.id === "web_presence")?.status).toBe("pass");
    expect(report.items.find((i) => i.id === "word_count")?.status).toBe("warn");
    expect(report.items.find((i) => i.id === "career_gap")?.status).toBe("pass");
    expect(report.items.find((i) => i.id === "spelling_punctuation")?.status).toBe("pass");
  });

  it("warns on Career Gap > 3 months and Spelling/Punctuation typos", () => {
    const report = evaluateRecruiterTips({
      cvText: [
        "SUMMARY",
        "Frontend Engineer with experiance in the the web stack ,building UI.",
        "WORK EXPERIENCE",
        "Company B | 01/2024 - 01/2025",
        "- Built portal.",
        "Company A | 01/2022 - 06/2023",
        "- Built dashboard."
      ].join("\n"),
      jdText: "Looking for Frontend Engineer."
    });

    const gap = report.items.find((i) => i.id === "career_gap");
    const spelling = report.items.find((i) => i.id === "spelling_punctuation");
    expect(gap?.status).toBe("warn");
    expect(gap?.message).toContain("7-month");
    expect(spelling?.status).toBe("warn");
  });

  it("warns when JD specifies no years or CV has buzzwords and < 5 measurable results", () => {
    const report = evaluateRecruiterTips({
      cvText: [
        "SUMMARY",
        "Hardworking self-starter and team player.",
        "- Tối ưu hệ thống giảm 20% độ trễ."
      ].join("\n"),
      jdText: "Chúng tôi tìm kiếm ứng viên thành thạo ReactJS và Docker."
    });

    expect(report.items.find((i) => i.id === "job_level")?.status).toBe("warn");
    expect(report.items.find((i) => i.id === "measurable_results")?.status).toBe("warn");
    expect(report.items.find((i) => i.id === "resume_tone")?.status).toBe("warn");
    expect(report.items.find((i) => i.id === "web_presence")?.status).toBe("warn");
  });
});
