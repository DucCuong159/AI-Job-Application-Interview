import type { IndustryType } from "./industries";

export const INTERVIEW_ROUND_TYPES = [
  "HR_SCREENING",
  "SPECIALIST_TECHNICAL",
  "CEO_EXECUTIVE",
  "OFFER_NEGOTIATION"
] as const;

export type InterviewRoundType = (typeof INTERVIEW_ROUND_TYPES)[number];

export const INTERVIEW_ROUND_LABELS: Record<InterviewRoundType, { en: string; vi: string }> = {
  HR_SCREENING: {
    en: "HR Screening",
    vi: "Vòng 1: Sàng lọc HR (HR Screening)"
  },
  SPECIALIST_TECHNICAL: {
    en: "Specialist / Technical Lead Panel",
    vi: "Vòng 2: Hội đồng Chuyên môn / Tech Lead"
  },
  CEO_EXECUTIVE: {
    en: "CEO / Executive Alignment",
    vi: "Vòng 3: Phỏng vấn CEO / Ban Giám đốc"
  },
  OFFER_NEGOTIATION: {
    en: "HR Offer Negotiation",
    vi: "Vòng 4: Đàm phán Offer cùng HR"
  }
};

export const INTERVIEW_SESSION_STATUSES = [
  "IN_PROGRESS",
  "SCORING",
  "COMPLETED",
  "FAILED",
  "ABORTED"
] as const;

export type InterviewSessionStatus = (typeof INTERVIEW_SESSION_STATUSES)[number];

export const INTERVIEW_MESSAGE_ROLES = ["INTERVIEWER", "CANDIDATE", "SYSTEM"] as const;

export type InterviewMessageRole = (typeof INTERVIEW_MESSAGE_ROLES)[number];

export const INTERVIEW_TURN_KINDS = [
  "MAIN",
  "FOLLOW_UP",
  "HINT_REQUEST",
  "TRANSITION"
] as const;

export type InterviewTurnKind = (typeof INTERVIEW_TURN_KINDS)[number];

export const SCORECARD_STATUSES = ["PENDING", "PROCESSING", "COMPLETED", "FAILED"] as const;

export type ScorecardStatus = (typeof SCORECARD_STATUSES)[number];

export const HIRE_VERDICTS = ["STRONG_HIRE", "HIRE", "LEAN_HIRE", "NO_HIRE"] as const;

export type HireVerdict = (typeof HIRE_VERDICTS)[number];

export const SALARY_CURRENCIES = ["VND", "USD"] as const;

export type SalaryCurrency = (typeof SALARY_CURRENCIES)[number];

export const SALARY_BASES = ["GROSS", "NET"] as const;

export type SalaryBasis = (typeof SALARY_BASES)[number];

export const INTERVIEW_ACTIONS = ["answer", "skip", "next_stage"] as const;

export type InterviewAction = (typeof INTERVIEW_ACTIONS)[number];

export const INTERVIEW_FEEDBACK_MODES = ["END_OF_SESSION", "AFTER_EACH_TURN"] as const;

export type InterviewFeedbackMode = (typeof INTERVIEW_FEEDBACK_MODES)[number];

export const INTERVIEW_PREFERRED_NEXT_TURN_KINDS = ["MAIN", "FOLLOW_UP"] as const;

export type InterviewPreferredNextTurnKind =
  (typeof INTERVIEW_PREFERRED_NEXT_TURN_KINDS)[number];

export const MAX_MAIN_QUESTIONS_PER_STAGE = 3;
export const MAX_FOLLOW_UPS_PER_STAGE = 3;
export const INTERVIEW_CUSTOM_MAIN_MIN = 1;
export const INTERVIEW_CUSTOM_MAIN_MAX = 6;
export const INTERVIEW_CUSTOM_FOLLOW_UP_MIN = 0;
export const INTERVIEW_CUSTOM_FOLLOW_UP_MAX = 6;
export const INTERVIEW_ANSWER_MAX_CHARS = 8000;

export interface StageTurnLimitOverride {
  maxMainQuestions?: number | null;
  maxFollowUps?: number | null;
}

export type StageTurnLimitsMap = Record<string, StageTurnLimitOverride>;

export function getStageTurnLimits(
  roundType: InterviewRoundType,
  stageOrder?: number,
  stageLimits?: StageTurnLimitsMap | null
): {
  maxMainQuestions: number;
  maxFollowUps: number;
} {
  let defaultMain: number;
  let defaultFollowUps: number;

  if (roundType === "SPECIALIST_TECHNICAL") {
    if (stageOrder === 1) {
      defaultMain = 1;
      defaultFollowUps = 2;
    } else {
      defaultMain = MAX_MAIN_QUESTIONS_PER_STAGE;
      defaultFollowUps = MAX_FOLLOW_UPS_PER_STAGE;
    }
  } else {
    // Rounds 1 (HR), 3 (CEO), 4 (Offer): default 1 main + 2 follow-ups per stage
    defaultMain = 1;
    defaultFollowUps = 2;
  }

  const override = stageOrder !== undefined ? stageLimits?.[String(stageOrder)] : undefined;
  const customMain = override?.maxMainQuestions;
  const customFollowUps = override?.maxFollowUps;

  return {
    maxMainQuestions:
      typeof customMain === "number" &&
      Number.isInteger(customMain) &&
      customMain >= INTERVIEW_CUSTOM_MAIN_MIN &&
      customMain <= INTERVIEW_CUSTOM_MAIN_MAX
        ? customMain
        : defaultMain,
    maxFollowUps:
      typeof customFollowUps === "number" &&
      Number.isInteger(customFollowUps) &&
      customFollowUps >= INTERVIEW_CUSTOM_FOLLOW_UP_MIN &&
      customFollowUps <= INTERVIEW_CUSTOM_FOLLOW_UP_MAX
        ? customFollowUps
        : defaultFollowUps
  };
}

export interface InterviewStageBlueprint {
  readonly stageOrder: number;
  readonly key: string;
  readonly titleEn: string;
  readonly titleVi: string;
  readonly focusEn: string;
  readonly focusVi: string;
  readonly targetDurationLabel: string;
}

export const ROUND_STAGE_BLUEPRINTS: Record<
  InterviewRoundType,
  readonly InterviewStageBlueprint[]
> = {
  HR_SCREENING: [
    {
      stageOrder: 1,
      key: "hr_intro_motivation",
      titleEn: "Introduction & Motivation",
      titleVi: "Giới thiệu & Động lực ứng tuyển",
      focusEn:
        "Warm-up & 1-1.5m Elevator Pitch: verify confidence, concise structure, career trajectory, and why this company/role — strictly WITHOUT deep experience interrogation, salary, or technical trivia.",
      focusVi:
        "Chào hỏi & Giới thiệu bản thân (1-1.5 phút): kiểm tra sự tự tin, cấu trúc súc tích, động lực chọn công ty/vị trí và định hướng cá nhân — tuyệt đối KHÔNG hỏi sâu chi tiết dự án hay mức lương.",
      targetDurationLabel: "3-5 min"
    },
    {
      stageOrder: 2,
      key: "hr_core_fit",
      titleEn: "Core Experience & JD Alignment",
      titleVi: "Kinh nghiệm cốt lõi & Độ khớp JD",
      focusEn:
        "Validate must-have JD requirements against real CV milestones, direct personal ownership (vs team), quantified outcomes, and work stability — strictly WITHOUT asking salary/Gross/Net or notice period yet.",
      focusVi:
        "Đối chiếu yêu cầu bắt buộc trong JD với kinh nghiệm thực chiến trên CV, mức độ đóng góp trực tiếp của cá nhân, con số đo lường và lý do chuyển việc — tuyệt đối KHÔNG hỏi mức lương hay thời gian nhận việc ở bước này.",
      targetDurationLabel: "5-7 min"
    },
    {
      stageOrder: 3,
      key: "hr_comp_availability",
      titleEn: "Compensation (Gross/Net) & Notice Period",
      titleVi: "Mức lương kỳ vọng (Gross/Net) & Thời gian nhận việc",
      focusEn: "Align salary expectations (Gross vs Net), probation expectations, and notice period readiness.",
      focusVi: "Trao đổi rõ kỳ vọng thu nhập (Gross/Net), chế độ thử việc và thời gian có thể onboard.",
      targetDurationLabel: "3-5 min"
    },
    {
      stageOrder: 4,
      key: "hr_reverse_qa",
      titleEn: "Candidate Reverse Q&A",
      titleVi: "Ứng viên đặt câu hỏi ngược lại cho HR",
      focusEn:
        "Invite the candidate to ask questions to HR, evaluate question sharpness, answer realistically as HR about hiring timeline/team culture/evaluation criteria, and close with 1 high-impact follow-up suggestion.",
      focusVi:
        "Mời ứng viên đặt câu hỏi cho HR, đánh giá độ sắc sảo của câu hỏi, trả lời đúng vai HR về quy trình/văn hóa/tiêu chí đánh giá và gợi ý 1 câu phản hồi chốt hạ ghi điểm.",
      targetDurationLabel: "3 min"
    }
  ],
  SPECIALIST_TECHNICAL: [
    {
      stageOrder: 1,
      key: "tech_intro_positioning",
      titleEn: "Panel Intro & Candidate Positioning",
      titleVi: "Mở đầu & Định vị bản thân",
      focusEn: "Deliver a sharp 60-90s positioning pitch highlighting domain identity, scale, and readiness for the team's mission.",
      focusVi: "Trình bày phần giới thiệu 60-90 giây sắc nét: nền tảng, thành tích nổi bật và giá trị cốt lõi mang lại cho team.",
      targetDurationLabel: "3-5 min"
    },
    {
      stageOrder: 2,
      key: "tech_cv_deep_dive_delivery",
      titleEn: "CV Deep-Dive, Ownership & Production Delivery",
      titleVi: "Đào sâu CV, Dự án thực chiến & Vận hành/Release",
      focusEn:
        "Probe concrete projects on CV: authenticity, individual contribution vs team, measurable metrics, gap checks, monitoring, error handling, and rollback/release workflows.",
      focusVi:
        "Bóc tách trực tiếp dự án trên CV: tính xác thực, đóng góp trực tiếp của cá nhân (thay vì nói chung chung về team), tư duy đo lường kết quả, lỗ hổng kinh nghiệm và quy trình release/rollback.",
      targetDurationLabel: "15-20 min"
    },
    {
      stageOrder: 3,
      key: "tech_fundamentals_case_design",
      titleEn: "Core Fundamentals & Practical Case / System Design",
      titleVi: "Kiến thức cốt lõi & Giải bài toán thiết kế thực tế",
      focusEn:
        "Test core domain mechanics and 1 realistic day-to-day case/system design scenario checking logical methodology, trade-offs, bottlenecks, and edge-case handling.",
      focusVi:
        "Kiểm tra kiến thức nền tảng cốt lõi và 1 bài toán tình huống thực tế (Case Study / System Design) đánh giá tư duy logic, phương pháp luận, đánh đổi giải pháp và xử lý ngoại lệ (edge cases).",
      targetDurationLabel: "15-20 min"
    },
    {
      stageOrder: 4,
      key: "tech_team_fit_behavioral",
      titleEn: "Cross-Team Collaboration, Mindset & Alignment",
      titleVi: "Phối hợp liên phòng ban, Thái độ & Định hướng",
      focusEn:
        "Behavioral & Culture Fit via STAR (Situation-Task-Action-Result): collaboration across functions, handling disagreement with manager/peers, ownership under pressure, and adapting to new domains.",
      focusVi:
        "Câu hỏi hành vi (Behavioral & Culture Fit) đánh giá theo khung STAR: phối hợp liên phòng ban, xử lý áp lực/sự cố, bất đồng quan điểm với sếp/đồng nghiệp, thái độ cầu thị và tinh thần Ownership.",
      targetDurationLabel: "5-10 min"
    },
    {
      stageOrder: 5,
      key: "tech_reverse_qa",
      titleEn: "Candidate Reverse Q&A",
      titleVi: "Ứng viên đặt câu hỏi cho Hội đồng chuyên môn",
      focusEn:
        "Invite strategic questions for the Hiring Manager/Tech Lead, rate question sharpness, answer realistically about architecture/workflow/probation goals, and suggest 1 high-impact closing follow-up line.",
      focusVi:
        "Mời ứng viên đặt câu hỏi cho Hội đồng chuyên môn, đánh giá độ sắc sảo, đóng vai trả lời thực tế về kiến trúc/quy trình/mục tiêu thử việc và gợi ý 1 câu phản hồi chốt hạ ghi điểm.",
      targetDurationLabel: "5 min"
    }
  ],
  CEO_EXECUTIVE: [
    {
      stageOrder: 1,
      key: "ceo_business_vision",
      titleEn: "Business Problem & Strategic Vision",
      titleVi: "Bài toán kinh doanh & Tầm nhìn chiến lược",
      focusEn: "Connect the role's day-to-day execution to company revenue, customer retention, cost efficiency, and competitive moat.",
      focusVi: "Gắn kết năng lực chuyên môn với bài toán tăng trưởng, khách hàng, hiệu quả chi phí và mục tiêu dài hạn của công ty.",
      targetDurationLabel: "6-8 min"
    },
    {
      stageOrder: 2,
      key: "ceo_ownership_roi",
      titleEn: "Extreme Ownership, Impact & ROI",
      titleVi: "Tinh thần làm chủ, Kết quả định lượng & ROI",
      focusEn: "Examine high-stakes decisions, measurable ROI delivered, accountability under setbacks, and resource trade-offs.",
      focusVi: "Kiểm tra các quyết định quan trọng, ROI thực tế đã tạo ra, tinh thần nhận trách nhiệm khi có rủi ro và cách tối ưu nguồn lực.",
      targetDurationLabel: "8-10 min"
    },
    {
      stageOrder: 3,
      key: "ceo_ambiguity_pressure",
      titleEn: "Ambiguity & Executive Pressure",
      titleVi: "Xử lý mơ hồ & Áp lực điều hành",
      focusEn: "Test decision-making when requirements shift rapidly, priorities collide, or cross-functional buy-in is missing.",
      focusVi: "Thử thách khả năng ra quyết định khi yêu cầu thay đổi liên tục, thiếu dữ liệu hoặc xung đột ưu tiên giữa các khối.",
      targetDurationLabel: "6-8 min"
    },
    {
      stageOrder: 4,
      key: "ceo_culture_reverse_qa",
      titleEn: "Culture Alignment & Reverse Q&A",
      titleVi: "Độ khớp văn hóa & Câu hỏi dành cho CEO",
      focusEn: "Assess leadership values compatibility and quality of strategic questions posed back to the CEO.",
      focusVi: "Kiểm tra độ khớp giá trị cốt lõi và chất lượng câu hỏi chiến lược ứng viên dành cho CEO.",
      targetDurationLabel: "5 min"
    }
  ],
  OFFER_NEGOTIATION: [
    {
      stageOrder: 1,
      key: "offer_initial_framing",
      titleEn: "Initial Offer Framing & Market Context",
      titleVi: "Tiếp nhận Offer ban đầu & Bối cảnh ngân sách",
      focusEn: "HR presents initial compensation structure (Base, allowances, probation, bonus) and tests candidate appreciation and anchoring.",
      focusVi: "HR đưa ra gói Offer khởi điểm và quan sát thái độ chuyên nghiệp, cách neo giá trị của ứng viên trước khi vào số cụ thể.",
      targetDurationLabel: "4-5 min"
    },
    {
      stageOrder: 2,
      key: "offer_base_salary_ally",
      titleEn: "Base Salary Negotiation (Winning HR as Internal Advocate)",
      titleVi: "Thương lượng Lương (Biến HR thành đồng minh bảo vệ Offer)",
      focusEn: "Push back constructively on base salary (Gross/Net) with concrete interview performance & market evidence so HR feels equipped to advocate upward to Hiring Manager & Finance.",
      focusVi: "Trình bày luận điểm dựa trên giá trị thực tế và mặt bằng thị trường để thuyết phục HR đứng về phía mình khi trình sếp/Tài chính duyệt mức lương cao hơn.",
      targetDurationLabel: "8-10 min"
    },
    {
      stageOrder: 3,
      key: "offer_total_comp_levers",
      titleEn: "Total Compensation Levers & Counter-Offer Tact",
      titleVi: "Đàm phán Tổng thu nhập, Thử việc, Review & Counter-offer",
      focusEn: "Negotiate non-base levers (100% probation salary, 6-month review KPI, sign-on bonus, allowances) and handle counter-offer or budget-cap objections smoothly.",
      focusVi: "Thương lượng các đòn bẩy ngoài lương cứng (lương thử việc, lộ trình review 6 tháng, thưởng/phụ cấp) và xử lý khéo léo tình huống trần ngân sách.",
      targetDurationLabel: "6-8 min"
    },
    {
      stageOrder: 4,
      key: "offer_win_win_closing",
      titleEn: "Win-Win Closing & Onboarding Commitment",
      titleVi: "Chốt Offer Win-Win & Cam kết gia nhập",
      focusEn: "Confirm written offer summary, exact Gross/Net terms, notice period handover plan, and mutual commitment.",
      focusVi: "Xác nhận lại các điều khoản bằng văn bản (Gross/Net, phúc lợi, lộ trình) và chốt thời gian bàn giao/nhận việc rõ ràng.",
      targetDurationLabel: "3-4 min"
    }
  ]
};

export interface IndustryInterviewAdapter {
  readonly domainLabel: string;
  readonly specialistPersonaEn: string;
  readonly specialistPersonaVi: string;
  readonly deliveryAndOpsFocusEn: string;
  readonly deliveryAndOpsFocusVi: string;
  readonly coreFundamentalsFocusEn: string;
  readonly coreFundamentalsFocusVi: string;
  readonly practicalCaseFocusEn: string;
  readonly practicalCaseFocusVi: string;
}

export const INDUSTRY_INTERVIEW_ADAPTERS: Record<IndustryType, IndustryInterviewAdapter> = {
  SOFTWARE_ENGINEERING: {
    domainLabel: "Software Engineering",
    specialistPersonaEn: "Principal Software Engineer & Tech Lead",
    specialistPersonaVi: "Tech Lead / Kiến trúc sư Hệ thống",
    deliveryAndOpsFocusEn: "Git branching/release strategy, CI/CD pipelines, monitoring, API/timeout handling, and zero-downtime rollback plans.",
    deliveryAndOpsFocusVi: "Quy trình Git/CI/CD, release Staging/Prod, xử lý lỗi API/timeout, monitoring và phương án rollback khi sự cố.",
    coreFundamentalsFocusEn: "Runtime internals, state/data consistency, database indexing/transactions, caching, security (XSS/CSRF/Auth), and async bottlenecks.",
    coreFundamentalsFocusVi: "Kiến thức nền về runtime, quản lý state/dữ liệu, tối ưu truy vấn DB/Cache, bảo mật (XSS/CSRF/Auth) và hệ thống bất đồng bộ.",
    practicalCaseFocusEn: "Design an architecture/UI/backend flow from the JD product domain handling complex constraints, real-time progress, memory safety, and trade-offs.",
    practicalCaseFocusVi: "Thiết kế kiến trúc tính năng sát sản phẩm trong JD (ràng buộc chéo, tiến trình realtime bất đồng bộ, chống memory leak/bottleneck và đánh đổi)."
  },
  MARKETING: {
    domainLabel: "Marketing & Growth",
    specialistPersonaEn: "Head of Growth & Performance Marketing Lead",
    specialistPersonaVi: "Trưởng phòng Marketing / Growth Lead",
    deliveryAndOpsFocusEn: "Campaign launch QA, UTM/attribution tracking, A/B experiment governance, budget pacing, and crisis/ad-account rollback plans.",
    deliveryAndOpsFocusVi: "Quy trình chạy chiến dịch đa kênh, kiểm soát tracking/attribution, quản trị ngân sách theo ngày và xử lý khi chiến dịch kém hiệu quả.",
    coreFundamentalsFocusEn: "Full-funnel conversion (CAC, LTV, ROAS, retention), ICP messaging, SEO/paid/CRM channel mechanics, and cohort attribution.",
    coreFundamentalsFocusVi: "Chỉ số phễu chuyển đổi (CAC, LTV, ROAS, Retention), định vị thông điệp theo ICP, cơ chế SEO/Paid/CRM và phân tích cohort.",
    practicalCaseFocusEn: "Build a 90-day GTM or pipeline recovery plan with constrained budget, channel allocation trade-offs, and KPI measurement.",
    practicalCaseFocusVi: "Lập kế hoạch tăng trưởng/ra mắt sản phẩm 90 ngày với ngân sách giới hạn, phân bổ kênh và bộ KPI đo lường hiệu quả."
  },
  SALES: {
    domainLabel: "Sales & Business Development",
    specialistPersonaEn: "VP of Sales / Commercial Director",
    specialistPersonaVi: "Giám đốc Kinh doanh / Trưởng phòng Sales",
    deliveryAndOpsFocusEn: "CRM pipeline hygiene, forecasting accuracy, deal qualification cadence (MEDDIC/BANT), and multi-stakeholder closing playbooks.",
    deliveryAndOpsFocusVi: "Quản trị pipeline trên CRM, dự báo doanh số, sàng lọc cơ hội (MEDDIC/BANT) và quy trình chốt deal nhiều bên ra quyết định.",
    coreFundamentalsFocusEn: "Discovery questioning, ROI value selling, objection & discount defense, contract negotiation, and account expansion.",
    coreFundamentalsFocusVi: "Kỹ năng khai thác nỗi đau khách hàng, bán hàng theo giá trị ROI, xử lý từ chối/đòi giảm giá và mở rộng doanh thu tài khoản.",
    practicalCaseFocusEn: "Roleplay rescuing a stalled enterprise deal or mapping an outbound strategy to hit a quarterly quota gap.",
    practicalCaseFocusVi: "Xử lý tình huống cứu một deal lớn đang bị chững ở bước phê duyệt hoặc lập kế hoạch bù hụt KPI doanh số quý."
  },
  FINANCE: {
    domainLabel: "Finance & Accounting",
    specialistPersonaEn: "Finance Director / FP&A Controller",
    specialistPersonaVi: "Giám đốc Tài chính / Trưởng ban Kiểm soát",
    deliveryAndOpsFocusEn: "Month-end close controls, audit readiness, ERP reconciliation workflows, compliance checklists, and variance escalation.",
    deliveryAndOpsFocusVi: "Quy trình khóa sổ cuối kỳ, kiểm soát nội bộ, chuẩn bị kiểm toán, đối soát ERP và báo cáo sai lệch ngân sách.",
    coreFundamentalsFocusEn: "Three-statement modeling, working capital & cashflow forecasting, unit economics, tax/IFRS/VAS compliance, and risk controls.",
    coreFundamentalsFocusVi: "Mô hình 3 báo cáo tài chính, quản trị dòng tiền/vốn lưu động, unit economics, chuẩn mực kế toán/thuế và kiểm soát rủi ro.",
    practicalCaseFocusEn: "Diagnose margin compression or cashflow crunch across business units and propose actionable cost/pricing trade-offs.",
    practicalCaseFocusVi: "Phân tích tình huống biên lợi nhuận suy giảm hoặc căng thẳng dòng tiền và đề xuất phương án tái phân bổ chi phí/giá."
  },
  PRODUCT: {
    domainLabel: "Product Management",
    specialistPersonaEn: "Head of Product / Group Product Manager",
    specialistPersonaVi: "Trưởng bộ phận Sản phẩm (Head of Product)",
    deliveryAndOpsFocusEn: "PRD clarity, sprint scope negotiation with Engineering/Design, phased rollouts, feature flags, and post-launch telemetry.",
    deliveryAndOpsFocusVi: "Viết PRD sắc nét, cân đối scope với Engineering/Design, rollout theo giai đoạn, feature flags và theo dõi metric sau release.",
    coreFundamentalsFocusEn: "User discovery, prioritization frameworks, North Star & guardrail metrics, experiment design, and monetization trade-offs.",
    coreFundamentalsFocusVi: "Phỏng vấn/khám phá nhu cầu người dùng, ưu tiên backlog, chỉ số North Star & guardrail, thiết kế A/B test và bài toán doanh thu.",
    practicalCaseFocusEn: "Prioritize conflicting stakeholder demands or diagnose a sudden drop in activation/retention on a core product flow.",
    practicalCaseFocusVi: "Giải quyết xung đột ưu tiên giữa Sales/Ops/Tech hoặc phân tích nguyên nhân rớt tỷ lệ kích hoạt/giữ chân người dùng."
  },
  HR: {
    domainLabel: "Human Resources & Talent",
    specialistPersonaEn: "HRBP Lead / Head of People Operations",
    specialistPersonaVi: "Trưởng phòng Nhân sự / HRBP Lead",
    deliveryAndOpsFocusEn: "Hiring SLA governance, onboarding workflows, HRIS data integrity, labor law compliance, and sensitive employee relations.",
    deliveryAndOpsFocusVi: "Quản trị SLA tuyển dụng, quy trình onboarding, độ chính xác dữ liệu HRIS, tuân thủ luật lao động và xử lý quan hệ lao động.",
    coreFundamentalsFocusEn: "Talent sourcing funnels, competency frameworks, C&B structuring, performance calibration, and retention diagnostics.",
    coreFundamentalsFocusVi: "Phễu tuyển dụng, khung năng lực, cấu trúc lương thưởng (C&B), đánh giá hiệu suất (KPI/OKR) và chẩn đoán tỷ lệ nghỉ việc.",
    practicalCaseFocusEn: "Design a turnaround plan for high 90-day attrition or hard-to-fill critical roles without inflating total payroll budget.",
    practicalCaseFocusVi: "Xử lý tình huống tỷ lệ nghỉ việc trong 90 ngày đầu tăng cao hoặc tắc nghẽn tuyển vị trí chủ chốt trong khung ngân sách cố định."
  },
  OPERATIONS: {
    domainLabel: "Operations & Supply Chain",
    specialistPersonaEn: "Operations Director / Process Excellence Lead",
    specialistPersonaVi: "Giám đốc Vận hành / Trưởng khối Operations",
    deliveryAndOpsFocusEn: "SOP standardization, SLA tracking, incident escalation playbooks, vendor QA, and contingency backups during peak load.",
    deliveryAndOpsFocusVi: "Chuẩn hóa SOP, giám sát SLA, quy trình xử lý sự cố vận hành, quản trị nhà cung cấp và phương án dự phòng mùa cao điểm.",
    coreFundamentalsFocusEn: "Throughput & bottleneck analysis, Lean/Six Sigma root-cause (5-Whys/Fishbone), cost-per-unit optimization, and capacity planning.",
    coreFundamentalsFocusVi: "Phân tích điểm nghẽn thông lượng, công cụ Lean/Six Sigma, tối ưu chi phí đơn vị và hoạch định công suất vận hành.",
    practicalCaseFocusEn: "Resolve an SLA breach spike caused by handoff delays or demand surge while balancing cost and quality.",
    practicalCaseFocusVi: "Tái thiết kế quy trình khi SLA vi phạm tăng vọt do tắc nghẽn bàn giao liên bộ phận hoặc tăng đột biến sản lượng."
  },
  OTHER: {
    domainLabel: "Specialized Professional Domain",
    specialistPersonaEn: "Hiring Manager & Domain Specialist Lead",
    specialistPersonaVi: "Quản lý chuyên môn / Trưởng bộ phận tuyển dụng",
    deliveryAndOpsFocusEn: "End-to-end execution workflow, quality checks, stakeholder sign-off, and contingency handling when deliverables slip.",
    deliveryAndOpsFocusVi: "Quy trình triển khai công việc đầu-cuối, kiểm soát chất lượng, nghiệm thu và phương án dự phòng khi phát sinh rủi ro.",
    coreFundamentalsFocusEn: "Domain-specific methodology, measurable KPI ownership, tool fluency from the JD, and continuous process improvement.",
    coreFundamentalsFocusVi: "Phương pháp luận cốt lõi của ngành, làm chủ KPI công việc, công cụ chuyên môn theo JD và cải tiến quy trình.",
    practicalCaseFocusEn: "Walk through a realistic end-to-end work scenario drawn from the JD responsibilities, including constraints and trade-offs.",
    practicalCaseFocusVi: "Giải quyết một bài toán nghiệp vụ thực tế từ phần mô tả công việc trong JD kèm các ràng buộc về thời gian và nguồn lực."
  }
};

export function getStageBlueprint(
  roundType: InterviewRoundType,
  stageOrder: number
): InterviewStageBlueprint {
  const blueprints = ROUND_STAGE_BLUEPRINTS[roundType];
  const clampedIndex = Math.min(Math.max(1, stageOrder), blueprints.length) - 1;
  const stage = blueprints[clampedIndex] ?? blueprints[0];
  if (!stage) {
    throw new Error(`No stage blueprint configured for round ${roundType}`);
  }
  return stage;
}
