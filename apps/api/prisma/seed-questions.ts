import {
  QuestionDifficulty,
  QuestionLevel,
  type PrismaClient,
} from "@prisma/client";

interface QuestionSeedInput {
  slug: string;
  questionTextVi: string;
  questionTextEn: string;
  level: QuestionLevel;
  difficulty: QuestionDifficulty;
  isGeneral: boolean;
  industryGroup?: string;
  discipline?: string;
  role?: string;
  companyName?: string;
  tags: string[];
  practiceCount: number;
}

const QUESTION_SEEDS: readonly QuestionSeedInput[] = [
  // --- GENERAL (10 questions) ---
  {
    slug: "gen-vi-intro-90s",
    questionTextVi:
      "Hãy giới thiệu ngắn gọn về bản thân bạn trong 90 giây và lý do ứng tuyển vào vị trí này?",
    questionTextEn:
      "Please introduce yourself briefly in 90 seconds and explain why you are applying for this role.",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["Behavioral", "Elevator Pitch"],
    practiceCount: 242,
  },
  {
    slug: "gen-vi-no-exp-contribution",
    questionTextVi:
      "Bạn chưa có nhiều kinh nghiệm thực tế thì có thể đóng góp giá trị gì cho team?",
    questionTextEn:
      "With limited hands-on experience so far, what value can you contribute to the team?",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["HR Screening", "Potential"],
    practiceCount: 182,
  },
  {
    slug: "gen-vi-conflict-resolution",
    questionTextVi:
      "Kể về một lần bạn bất đồng quan điểm với sếp hoặc đồng nghiệp và cách bạn giải quyết.",
    questionTextEn:
      "Tell me about a time you disagreed with your manager or a teammate and how you resolved it.",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["STAR", "Conflict"],
    practiceCount: 165,
  },
  {
    slug: "gen-vi-biggest-failure",
    questionTextVi:
      "Thất bại lớn nhất trong công việc của bạn là gì và bạn đã thay đổi quy trình làm việc ra sao sau đó?",
    questionTextEn:
      "What is your biggest professional failure and how did you change your way of working afterward?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["Ownership", "Growth Mindset"],
    practiceCount: 148,
  },
  {
    slug: "gen-vi-salary-expectation",
    questionTextVi:
      "Mức lương kỳ vọng (Gross/Net) của bạn là bao nhiêu và thời gian sớm nhất bạn có thể nhận việc?",
    questionTextEn:
      "What is your expected compensation (Gross/Net) and what is the earliest date you can start?",
    level: QuestionLevel.JUNIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["Compensation", "HR Screening"],
    practiceCount: 210,
  },
  {
    slug: "gen-vi-career-3-years",
    questionTextVi:
      "Bạn định vị mục tiêu phát triển sự nghiệp của mình trong 2 đến 3 năm tới như thế nào?",
    questionTextEn:
      "How do you envision your career growth over the next 2 to 3 years?",
    level: QuestionLevel.JUNIOR,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["Culture Fit", "Career Goal"],
    practiceCount: 129,
  },
  {
    slug: "gen-en-tell-me-about-yourself",
    questionTextVi:
      "Hãy giới thiệu về bản thân bạn và nêu bật một thành tựu mà bạn tự hào nhất.",
    questionTextEn:
      "Tell me about yourself and highlight one achievement you are most proud of.",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["Elevator Pitch", "HR Screening"],
    practiceCount: 198,
  },
  {
    slug: "gen-en-prioritize-tight-deadline",
    questionTextVi:
      "Bạn sắp xếp thứ tự ưu tiên công việc như thế nào khi nhiều deadline gấp trùng vào cùng một tuần?",
    questionTextEn:
      "How do you prioritize tasks when multiple urgent deadlines collide in the same week?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["Time Management", "STAR"],
    practiceCount: 134,
  },
  {
    slug: "gen-en-influence-without-authority",
    questionTextVi:
      "Kể về một tình huống bạn thuyết phục được các bên liên quan thống nhất một quyết định khó dù không có quyền hạn trực tiếp.",
    questionTextEn:
      "Describe a situation where you influenced stakeholders to align on a tough decision without formal authority.",
    level: QuestionLevel.LEAD,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: true,
    tags: ["Leadership", "Stakeholder"],
    practiceCount: 92,
  },
  {
    slug: "gen-en-why-leaving",
    questionTextVi:
      "Điều gì thúc đẩy bạn tìm kiếm một cơ hội công việc mới ở thời điểm hiện tại?",
    questionTextEn:
      "What motivates you to explore a new opportunity right now?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["HR Screening", "Motivation"],
    practiceCount: 155,
  },

  // --- IT / SOFTWARE ENGINEERING & OTHERS (14 questions) ---
  {
    slug: "it-fe-vi-high-traffic-perf",
    questionTextVi:
      "Làm thế nào để bạn tiếp cận khắc phục sự cố hiệu suất trong một ứng dụng web có lưu lượng truy cập cao?",
    questionTextEn:
      "How do you approach diagnosing and resolving performance bottlenecks in a high-traffic web application?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    companyName: "Viettel IDC",
    tags: ["web application", "Performance"],
    practiceCount: 174,
  },
  {
    slug: "it-fe-vi-virtual-tree-7000",
    questionTextVi:
      "Bạn tối ưu giao diện cây dữ liệu 7.000+ nodes bị giật lag trên trình duyệt bằng những kỹ thuật nào?",
    questionTextEn:
      "What techniques do you use to optimize a laggy 7,000+ node tree UI in the browser?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    tags: ["React", "Virtual Scrolling"],
    practiceCount: 141,
  },
  {
    slug: "it-fe-en-race-condition-memory-leak",
    questionTextVi:
      "Bạn ngăn chặn race condition và memory leak như thế nào khi xử lý các request API bất đồng bộ trong React?",
    questionTextEn:
      "How do you prevent race conditions and memory leaks when handling async API requests in React?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    tags: ["React", "TypeScript", "Async"],
    practiceCount: 162,
  },
  {
    slug: "it-fe-en-httponly-jwt-security",
    questionTextVi:
      "Vì sao nên lưu refresh token trong HttpOnly SameSite cookie thay vì localStorage?",
    questionTextEn:
      "Why should refresh tokens be stored in HttpOnly SameSite cookies instead of localStorage?",
    level: QuestionLevel.JUNIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    tags: ["Security", "XSS", "Auth"],
    practiceCount: 121,
  },
  {
    slug: "it-be-vi-idempotency-queue",
    questionTextVi:
      "Bạn thiết kế cơ chế idempotency và retry an toàn cho API thanh toán hoặc hàng đợi tác vụ nền như thế nào?",
    questionTextEn:
      "How do you design idempotency and safe retry mechanisms for payment APIs or background job queues?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "backend_developer",
    tags: ["System Design", "Redis", "Idempotency"],
    practiceCount: 136,
  },
  {
    slug: "it-be-en-n-plus-one-prisma",
    questionTextVi:
      "Hãy giải thích bài toán truy vấn N+1 là gì và cách bạn phát hiện, loại bỏ nó trong cơ sở dữ liệu quan hệ.",
    questionTextEn:
      "Explain what the N+1 query problem is and how you detect and eliminate it in a relational database.",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "backend_developer",
    tags: ["SQL", "ORM", "Performance"],
    practiceCount: 149,
  },
  {
    slug: "it-fs-vi-sse-vs-websocket",
    questionTextVi:
      "Khi nào bạn chọn Server-Sent Events (SSE) thay vì WebSocket cho tính năng streaming dữ liệu realtime?",
    questionTextEn:
      "When would you choose Server-Sent Events (SSE) over WebSocket for realtime data streaming?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "fullstack_developer",
    tags: ["SSE", "WebSocket", "Architecture"],
    practiceCount: 118,
  },
  {
    slug: "it-se-en-monorepo-vs-microfrontend",
    questionTextVi:
      "Những đánh đổi nào quyết định việc bạn chọn một modular monorepo duy nhất thay vì micro-frontends cho team đang mở rộng?",
    questionTextEn:
      "What trade-offs drive your decision between a single modular monorepo and micro-frontends for a growing team?",
    level: QuestionLevel.LEAD,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "software_engineer",
    tags: ["Architecture", "Trade-offs"],
    practiceCount: 74,
  },
  {
    slug: "it-mob-vi-offline-sync",
    questionTextVi:
      "Bạn thiết kế chiến lược cache offline và đồng bộ dữ liệu khi mạng chập chờn cho ứng dụng mobile ra sao?",
    questionTextEn:
      "How do you design an offline caching and data synchronization strategy for a mobile app on unreliable networks?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "mobile_developer",
    tags: ["Mobile", "Offline-first"],
    practiceCount: 58,
  },
  {
    slug: "it-bc-en-reentrancy-guard",
    questionTextVi:
      "Bạn phát hiện và ngăn chặn lỗ hổng reentrancy trong smart contract như thế nào?",
    questionTextEn:
      "How do you identify and prevent reentrancy vulnerabilities in smart contracts?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "blockchain_engineer",
    tags: ["Security", "Solidity"],
    practiceCount: 42,
  },
  {
    slug: "it-qa-vi-flaky-e2e-tests",
    questionTextVi:
      "Bạn xử lý tình trạng kiểm thử E2E (Playwright/Cypress) bị flaky trên CI/CD như thế nào?",
    questionTextEn:
      "How do you investigate and eliminate flaky E2E tests (Playwright/Cypress) in CI/CD?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_testing",
    role: "automation_qa",
    tags: ["Playwright", "CI/CD"],
    practiceCount: 86,
  },
  {
    slug: "it-ai-en-rag-hallucination",
    questionTextVi:
      "Bạn sẽ giảm thiểu hiện tượng ảo giác (hallucination) trong hệ thống RAG production trên tài liệu doanh nghiệp ra sao?",
    questionTextEn:
      "How would you reduce hallucinations in a production RAG pipeline over enterprise documents?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "it",
    discipline: "ai",
    role: "ai_engineer",
    tags: ["RAG", "LLM", "Evaluation"],
    practiceCount: 112,
  },
  {
    slug: "it-devops-en-zero-downtime-rollback",
    questionTextVi:
      "Trình bày chiến lược triển khai zero-downtime và cách bạn xử lý rollback cơ sở dữ liệu an toàn.",
    questionTextEn:
      "Walk through a zero-downtime deployment strategy and how you handle database rollback safely.",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "it",
    discipline: "it_infrastructure",
    role: "devops_engineer",
    tags: ["CI/CD", "Kubernetes", "DB Migrations"],
    practiceCount: 88,
  },
  {
    slug: "it-pm-vi-feature-drop-activation",
    questionTextVi:
      "Tỷ lệ kích hoạt (Activation) của tính năng mới giảm 15% sau release. Bạn sẽ điều tra theo trình tự nào?",
    questionTextEn:
      "Activation for a newly released feature dropped 15% after launch. What order would you investigate in?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "it",
    discipline: "product_management",
    role: "product_manager",
    tags: ["Metrics", "Funnel", "Debugging"],
    practiceCount: 109,
  },

  // --- MARKETING (5 questions) ---
  {
    slug: "mkt-vi-which-track-content",
    questionTextVi:
      "Bạn muốn phát triển theo mảng Marketing nào (Content, Performance hay Brand) và vì sao?",
    questionTextEn:
      "Which Marketing track do you want to grow into (Content, Performance, or Brand) and why?",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: false,
    industryGroup: "marketing",
    discipline: "content_brand",
    role: "content_marketer",
    tags: ["Career Fit", "Content"],
    practiceCount: 223,
  },
  {
    slug: "mkt-vi-intern-learning-goal",
    questionTextVi:
      "Bạn mong muốn học được điều gì khi tham gia chương trình thực tập Marketing tại công ty?",
    questionTextEn:
      "What do you hope to learn by joining our Marketing internship program?",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: false,
    industryGroup: "marketing",
    discipline: "digital_growth",
    role: "performance_marketer",
    tags: ["Internship", "Motivation"],
    practiceCount: 139,
  },
  {
    slug: "mkt-vi-cac-spike-35",
    questionTextVi:
      "Nếu CAC tăng 35% trong 2 tuần dù ngân sách không đổi, bạn điều tra từ tầng nào của phễu?",
    questionTextEn:
      "If CAC spikes 35% in 2 weeks with an unchanged budget, which funnel layer do you investigate first?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "marketing",
    discipline: "digital_growth",
    role: "growth_marketer",
    companyName: "FinFlow APAC",
    tags: ["CAC", "LTV", "Attribution"],
    practiceCount: 127,
  },
  {
    slug: "mkt-en-ab-test-design",
    questionTextVi:
      "Bạn thiết kế một thử nghiệm A/B có ý nghĩa thống kê cho chuỗi email onboarding SaaS như thế nào?",
    questionTextEn:
      "How do you design a statistically sound A/B test for a SaaS onboarding email flow?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "marketing",
    discipline: "digital_growth",
    role: "growth_marketer",
    tags: ["Experimentation", "CRO"],
    practiceCount: 68,
  },
  {
    slug: "mkt-vi-pr-crisis-response",
    questionTextVi:
      "Kể về cách bạn xây dựng kịch bản truyền thông khi thương hiệu đối mặt phản hồi tiêu cực trên mạng xã hội.",
    questionTextEn:
      "Describe how you build a communications playbook when a brand faces negative backlash on social media.",
    level: QuestionLevel.LEAD,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "marketing",
    discipline: "pr_comms",
    role: "communications_manager",
    tags: ["Crisis PR", "Brand"],
    practiceCount: 51,
  },

  // --- SALES (4 questions) ---
  {
    slug: "sales-vi-price-objection-25",
    questionTextVi:
      "Khách hàng nói 'Giá bên em cao hơn đối thủ 25%'. Bạn sẽ phản hồi và giữ biên lợi nhuận ra sao?",
    questionTextEn:
      "A prospect says, 'Your price is 25% higher than your competitor.' How do you respond while protecting margin?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "sales",
    discipline: "b2b_sales",
    role: "account_executive",
    tags: ["Objection Handling", "ROI"],
    practiceCount: 116,
  },
  {
    slug: "sales-vi-fake-pipeline",
    questionTextVi:
      "Làm thế nào để bạn phát hiện một cơ hội trong pipeline B2B có đang bị 'ảo' khi forecast doanh số?",
    questionTextEn:
      "How do you detect whether a B2B pipeline opportunity is inflated when forecasting revenue?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "sales",
    discipline: "b2b_sales",
    role: "account_executive",
    tags: ["MEDDIC", "Forecasting"],
    practiceCount: 77,
  },
  {
    slug: "sales-en-30-60-90-pipeline",
    questionTextVi:
      "Trình bày kế hoạch 30-60-90 ngày của bạn để xây dựng một pipeline B2B chất lượng từ con số 0.",
    questionTextEn:
      "Outline your 30-60-90 day plan to build a qualified B2B pipeline from scratch.",
    level: QuestionLevel.JUNIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "sales",
    discipline: "b2b_sales",
    role: "sdr",
    tags: ["Outbound", "Pipeline"],
    practiceCount: 64,
  },
  {
    slug: "sales-vi-churn-renewal",
    questionTextVi:
      "Khi một khách hàng doanh nghiệp lớn báo không gia hạn hợp đồng, bạn tiếp cận giữ chân thế nào?",
    questionTextEn:
      "When a key enterprise account informs you they will not renew, how do you approach retention?",
    level: QuestionLevel.LEAD,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "sales",
    discipline: "account_bd",
    role: "key_account_manager",
    tags: ["Retention", "Negotiation"],
    practiceCount: 49,
  },

  // --- FINANCE (4 questions) ---
  {
    slug: "fin-vi-profit-up-cash-negative",
    questionTextVi:
      "Vì sao một công ty có lợi nhuận ròng tăng 20% nhưng dòng tiền hoạt động kinh doanh lại âm?",
    questionTextEn:
      "Why can a company grow net income by 20% while reporting negative operating cash flow?",
    level: QuestionLevel.JUNIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "finance",
    discipline: "fpa_corporate",
    role: "financial_analyst",
    tags: ["Cash Flow", "Working Capital"],
    practiceCount: 103,
  },
  {
    slug: "fin-vi-depreciation-3-statements",
    questionTextVi:
      "Hãy phân tích tác động lên 3 báo cáo tài chính khi chi phí khấu hao tăng thêm 10 tỷ đồng (thuế suất 20%).",
    questionTextEn:
      "Walk through the impact on all three financial statements when depreciation increases by 10B VND (20% tax rate).",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "finance",
    discipline: "fpa_corporate",
    role: "fpa_specialist",
    tags: ["3-Statements", "Accounting"],
    practiceCount: 95,
  },
  {
    slug: "fin-en-variance-cfo-story",
    questionTextVi:
      "Doanh thu tháng hụt 12% so với kế hoạch ngân sách. Bạn cấu trúc bản báo cáo chênh lệch súc tích cho CFO như thế nào?",
    questionTextEn:
      "Monthly revenue missed budget by 12%. How do you structure a concise variance readout for the CFO?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "finance",
    discipline: "fpa_corporate",
    role: "fpa_specialist",
    tags: ["FP&A", "Variance Analysis"],
    practiceCount: 62,
  },
  {
    slug: "fin-vi-month-end-close",
    questionTextVi:
      "Bạn kiểm soát sai sót và rút ngắn thời gian đóng sổ cuối tháng (month-end close) bằng cách nào?",
    questionTextEn:
      "How do you prevent errors and shorten the month-end close cycle?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "finance",
    discipline: "accounting_audit",
    role: "general_accountant",
    tags: ["Reconciliation", "Controls"],
    practiceCount: 44,
  },

  // --- HR (4 questions) ---
  {
    slug: "hr-vi-hard-role-45-days",
    questionTextVi:
      "Một vị trí khó đã mở 45 ngày chưa có ứng viên phù hợp. Bạn chẩn đoán phễu và tư vấn lại Hiring Manager ra sao?",
    questionTextEn:
      "A hard-to-fill role has been open for 45 days with no strong candidates. How do you diagnose the funnel and advise the Hiring Manager?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "hr",
    discipline: "talent_acquisition",
    role: "tech_recruiter",
    tags: ["Time-to-fill", "Intake"],
    practiceCount: 91,
  },
  {
    slug: "hr-vi-turnover-doubled",
    questionTextVi:
      "Tỷ lệ nghỉ việc ở một phòng ban tăng gấp đôi trong 6 tháng. Với vai trò HRBP bạn điều tra từ đâu?",
    questionTextEn:
      "Turnover in a department doubled over 6 months. As an HRBP, where do you start your investigation?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "hr",
    discipline: "hrbp_cb",
    role: "hrbp",
    tags: ["Retention", "People Analytics"],
    practiceCount: 73,
  },
  {
    slug: "hr-en-sell-total-rewards",
    questionTextVi:
      "Bạn chốt một ứng viên xuất sắc như thế nào khi mức lương cứng đề nghị thấp hơn một chút so với offer cạnh tranh cao nhất?",
    questionTextEn:
      "How do you close a top candidate when your base salary offer is slightly below the highest competing offer?",
    level: QuestionLevel.LEAD,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "hr",
    discipline: "talent_acquisition",
    role: "ta_lead",
    tags: ["Total Rewards", "Closing"],
    practiceCount: 56,
  },
  {
    slug: "hr-vi-cb-pay-band",
    questionTextVi:
      "Bạn xử lý tình huống nhân sự cũ phản ánh lương thấp hơn người mới tuyển ở cùng cấp bậc như thế nào?",
    questionTextEn:
      "How do you handle a situation where a tenured employee raises concerns about being paid less than a new hire at the same level?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "hr",
    discipline: "hrbp_cb",
    role: "cb_specialist",
    tags: ["C&B", "Pay Equity"],
    practiceCount: 61,
  },

  // --- OPERATIONS & CS (3 questions) ---
  {
    slug: "ops-vi-sla-drop-peak",
    questionTextVi:
      "Tỷ lệ hoàn thành đúng hạn (SLA) tụt từ 96% xuống 82% trong tuần cao điểm. Bạn xử lý ngắn hạn và dài hạn thế nào?",
    questionTextEn:
      "Your SLA dropped from 96% to 82% during peak week. What short-term and long-term actions do you take?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "operations_cs",
    discipline: "operations_mgmt",
    role: "operations_executive",
    tags: ["SLA", "Bottleneck"],
    practiceCount: 84,
  },
  {
    slug: "ops-en-csm-at-risk-account",
    questionTextVi:
      "Một khách hàng doanh nghiệp giảm 40% mức độ sử dụng sản phẩm trong 60 ngày. Bạn triển khai kế hoạch phục hồi ra sao?",
    questionTextEn:
      "An enterprise account has dropped product usage by 40% in 60 days. How do you run a recovery plan?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "operations_cs",
    discipline: "customer_success",
    role: "customer_success_manager",
    tags: ["Health Score", "Churn"],
    practiceCount: 47,
  },
  {
    slug: "ops-vi-sop-adoption",
    questionTextVi:
      "Làm sao để đội vận hành tuyến đầu tuân thủ quy trình mới khi họ đã quen làm theo cách cũ?",
    questionTextEn:
      "How do you drive frontline operations teams to adopt a new SOP when they are used to the old way?",
    level: QuestionLevel.LEAD,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "operations_cs",
    discipline: "operations_mgmt",
    role: "process_specialist",
    tags: ["Change Management", "SOP"],
    practiceCount: 39,
  },

  // --- LOGISTICS (2 questions) ---
  {
    slug: "log-vi-vendor-delay-2w",
    questionTextVi:
      "Nếu nhà cung cấp chính báo giao hàng trễ 2 tuần trước mùa cao điểm, kế hoạch ứng phó của bạn là gì?",
    questionTextEn:
      "If your primary supplier notifies you of a 2-week delay right before peak season, what is your contingency plan?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "logistics",
    discipline: "supply_chain",
    role: "supply_chain_analyst",
    tags: ["OTIF", "Safety Stock"],
    practiceCount: 46,
  },
  {
    slug: "log-en-supplier-negotiation",
    questionTextVi:
      "Bạn ưu tiên những chỉ số nào khi đánh giá và đàm phán lại điều khoản với các nhà cung cấp vận tải?",
    questionTextEn:
      "What metrics do you prioritize when auditing and renegotiating terms with freight vendors?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "logistics",
    discipline: "supply_chain",
    role: "procurement_specialist",
    tags: ["Procurement", "Cost"],
    practiceCount: 33,
  },

  // --- DESIGN (2 questions) ---
  {
    slug: "des-vi-ux-data-vs-aesthetic",
    questionTextVi:
      "Kể về lần bạn phải bảo vệ một quyết định trải nghiệm người dùng (UX) bằng dữ liệu trước góp ý cảm tính của stakeholder.",
    questionTextEn:
      "Tell me about a time you defended a UX decision with data against subjective stakeholder feedback.",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "design",
    discipline: "product_design",
    role: "ui_ux_designer",
    tags: ["UX Research", "Design System"],
    practiceCount: 72,
  },
  {
    slug: "des-en-design-system-adoption",
    questionTextVi:
      "Bạn đo lường mức độ thành công và tỷ lệ áp dụng của một design system dùng chung đối với developer bằng cách nào?",
    questionTextEn:
      "How do you measure the success and developer adoption of a shared design system?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "design",
    discipline: "product_design",
    role: "product_designer",
    tags: ["Design System", "Metrics"],
    practiceCount: 38,
  },

  // --- MANUFACTURING (2 questions) ---
  {
    slug: "mfg-vi-defect-rate-spike",
    questionTextVi:
      "Tỷ lệ lỗi sản phẩm (defect rate) trên dây chuyền tăng đột biến. Bạn áp dụng công cụ nào để tìm nguyên nhân gốc?",
    questionTextEn:
      "The defect rate on a production line spiked suddenly. Which tools do you use to isolate the root cause?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "manufacturing",
    discipline: "production_qa",
    role: "qa_qc_engineer",
    tags: ["5 Whys", "Fishbone", "QA/QC"],
    practiceCount: 31,
  },
  {
    slug: "mfg-en-oee-improvement",
    questionTextVi:
      "Bạn tính chỉ số OEE như thế nào và ưu tiên cải tiến giữa tổn thất khả dụng, hiệu suất và chất lượng ra sao?",
    questionTextEn:
      "How do you calculate OEE and prioritize improvements between availability, performance, and quality losses?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "manufacturing",
    discipline: "production_qa",
    role: "industrial_engineer",
    tags: ["OEE", "Lean"],
    practiceCount: 24,
  },

  // --- CONSULTING (2 questions) ---
  {
    slug: "con-vi-ambiguous-client-brief",
    questionTextVi:
      "Khi khách hàng đưa bài toán rất mơ hồ (vd: 'muốn tăng trưởng 30%'), bạn khung hóa vấn đề (issue tree) như thế nào?",
    questionTextEn:
      "When a client gives an ambiguous brief (e.g., 'we want 30% growth'), how do you structure the issue tree?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: false,
    industryGroup: "consulting",
    discipline: "management_ba",
    role: "management_consultant",
    tags: ["MECE", "Case Study"],
    practiceCount: 67,
  },
  {
    slug: "con-en-ba-conflicting-reqs",
    questionTextVi:
      "Bạn dung hòa các yêu cầu nghiệp vụ xung đột giữa Tài chính và Vận hành trong dự án triển khai ERP như thế nào?",
    questionTextEn:
      "How do you reconcile conflicting business requirements between Finance and Operations during an ERP rollout?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: false,
    industryGroup: "consulting",
    discipline: "management_ba",
    role: "business_analyst",
    tags: ["Requirements", "Stakeholder"],
    practiceCount: 41,
  },
];

export async function seedQuestions(prisma: PrismaClient): Promise<number> {
  for (const item of QUESTION_SEEDS) {
    await prisma.interviewQuestion.upsert({
      where: { slug: item.slug },
      update: {
        questionTextVi: item.questionTextVi,
        questionTextEn: item.questionTextEn,
        level: item.level,
        difficulty: item.difficulty,
        isGeneral: item.isGeneral,
        industryGroup: item.isGeneral ? null : (item.industryGroup ?? null),
        discipline: item.isGeneral ? null : (item.discipline ?? null),
        role: item.isGeneral ? null : (item.role ?? null),
        companyName: item.companyName ?? null,
        tagsJson: item.tags,
      },
      create: {
        slug: item.slug,
        questionTextVi: item.questionTextVi,
        questionTextEn: item.questionTextEn,
        level: item.level,
        difficulty: item.difficulty,
        isGeneral: item.isGeneral,
        industryGroup: item.isGeneral ? null : (item.industryGroup ?? null),
        discipline: item.isGeneral ? null : (item.discipline ?? null),
        role: item.isGeneral ? null : (item.role ?? null),
        companyName: item.companyName ?? null,
        tagsJson: item.tags,
        practiceCount: item.practiceCount,
      },
    });
  }

  return QUESTION_SEEDS.length;
}
