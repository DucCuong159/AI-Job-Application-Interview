import { Industry, JobLanguage, type Prisma, type PrismaClient } from "@prisma/client";
import { guideContentSchema, type GuideContent } from "@career-os/shared";

interface GuideSeedInput {
  slug: string;
  industry: Industry;
  language: JobLanguage;
  title: string;
  summary: string;
  seoTitle: string;
  seoDescription: string;
  readingTimeMin: number;
  sortOrder: number;
  content: GuideContent;
}

const GUIDE_SEEDS: readonly GuideSeedInput[] = [
  {
    slug: "software-engineering-frontend-system-design",
    industry: Industry.SOFTWARE_ENGINEERING,
    language: JobLanguage.VI,
    title: "Cẩm nang Phỏng vấn Frontend & System Design Thực chiến",
    summary:
      "Hệ thống hóa kiến thức cốt lõi từ React rendering lifecycle, tối ưu hiệu năng dữ liệu lớn, bảo mật trình duyệt đến cách trả lời bài toán kiến trúc hệ thống thực tế.",
    seoTitle: "Cẩm nang Phỏng vấn Software Engineering: Frontend & System Design",
    seoDescription:
      "Bộ câu hỏi mẫu, khung trả lời chuẩn, red flags và checklist trước giờ phỏng vấn Software Engineering / Frontend Engineer.",
    readingTimeMin: 10,
    sortOrder: 1,
    content: {
      keyConcepts: [
        {
          title: "React Rendering Lifecycle & Reconciliation",
          explanation:
            "Hiểu rõ khi nào component re-render (state, props, parent render, context), vai trò của key ổn định trong list và chi phí của commit phase trên DOM thật.",
        },
        {
          title: "Quản lý State & Caching Bất đồng bộ",
          explanation:
            "Tách bạch server state (TanStack Query / SWR) với client state cục bộ (Zustand / Redux Toolkit). Biết cách xử lý race condition bằng AbortController và stale-while-revalidate.",
        },
        {
          title: "Hiệu năng Trình duyệt & Core Web Vitals",
          explanation:
            "Nắm cơ chế đo và tối ưu LCP, INP, CLS; virtual scrolling cho danh sách hàng nghìn node; code splitting, lazy import và tránh layout thrashing.",
        },
        {
          title: "Bảo mật Frontend & Xác thực",
          explanation:
            "Phân biệt XSS và CSRF, hiểu vì sao HttpOnly + SameSite cookie an toàn hơn localStorage cho refresh token, cùng cơ chế rotation phát hiện reuse.",
        },
      ],
      commonQuestions: [
        {
          question: "Bạn tối ưu một màn hình danh sách/cây dữ liệu 7.000+ nodes bị giật lag như thế nào?",
          whatInterviewerTests:
            "Tư duy đo đạc trước khi tối ưu (profiling), hiểu bottleneck DOM và khả năng chọn đánh đổi.",
          strongAnswerOutline:
            "Bước 1: Profile bằng Chrome DevTools Performance / React Profiler để xác định thời gian nằm ở JS render hay layout/paint. Bước 2: Dùng virtualization/windowing để chỉ render vùng nhìn thấy. Bước 3: Flatten dữ liệu, lazy-expand node con, debounce search và memoize row. Bước 4: Nêu số liệu trước/sau (vd: 10s xuống <1s).",
          commonPitfall:
            "Nhảy thẳng vào việc bọc React.memo và useMemo tràn lan mà không có số liệu đo đạc hoặc không giảm số lượng DOM node.",
        },
        {
          question: "Khi gửi nhiều request tìm kiếm liên tiếp, bạn tránh race condition và memory leak bằng cách nào?",
          whatInterviewerTests:
            "Khả năng xử lý luồng bất đồng bộ thực tế trên SPA và dọn dẹp tài nguyên khi component unmount.",
          strongAnswerOutline:
            "Dùng AbortController gắn vào cleanup của useEffect (hoặc request sequence counter / TanStack Query cancellation). Hủy timer debounce, event listener, WebSocket subscription khi unmount để ngăn setState trên tài nguyên rò rỉ.",
          commonPitfall:
            "Chỉ nhắc tới debounce mà quên trường hợp mạng chậm khiến response cũ về sau và ghi đè kết quả mới.",
        },
        {
          question: "Thiết kế giao diện theo dõi tác vụ nền kéo dài nhiều phút (như cấp phát hạ tầng hoặc chấm điểm AI).",
          whatInterviewerTests:
            "Hiểu giao thức real-time (SSE vs WebSocket vs Polling), khả năng phục hồi khi mất mạng và UX trạng thái.",
          strongAnswerOutline:
            "Phân tích trade-off: SSE nhẹ hơn WebSocket cho luồng 1 chiều server->client và tự reconnect; fallback polling khi proxy chặn stream. Đảm bảo idempotency, hiển thị rõ PENDING/PROCESSING/COMPLETED/FAILED, có nút Retry an toàn.",
          commonPitfall:
            "Giữ HTTP POST chờ đồng bộ vài phút gây timeout gateway hoặc chọn WebSocket mà không giải thích lý do.",
        },
        {
          question: "Vì sao không nên lưu Refresh Token trong localStorage?",
          whatInterviewerTests:
            "Nhận thức bảo mật cơ bản khi phối hợp giữa Frontend và Backend auth flow.",
          strongAnswerOutline:
            "localStorage đọc được bởi mọi script trên origin nên bị đánh cắp toàn bộ nếu xảy ra XSS. Giải pháp: lưu Refresh Token trong cookie HttpOnly, Secure, SameSite=Lax, kết hợp Access Token ngắn hạn và DB rotation phát hiện reuse.",
          commonPitfall:
            "Nói chung chung là 'bảo mật kém' mà không gọi tên vector tấn công XSS hay biện pháp CSRF tương ứng.",
        },
        {
          question: "Kể về một sự cố production do Frontend gây ra và cách bạn xử lý/ngăn tái diễn.",
          whatInterviewerTests:
            "Tinh thần ownership, quy trình release/rollback và học hỏi sau sự cố.",
          strongAnswerOutline:
            "Áp dụng STAR: bối cảnh phát hành, cách phát hiện qua log/metric, hành động rollback nhanh để giảm ảnh hưởng, tìm nguyên nhân gốc (contract lệch, thiếu guard) và bổ sung test/CI gate chống lặp lại.",
          commonPitfall:
            "Đổ lỗi cho Backend/QA hoặc kể chuyện không có tác động rõ ràng lẫn bài học phòng ngừa.",
        },
      ],
      redFlags: [
        "Tối ưu hiệu năng cảm tính mà không nhắc tới profiling hay metric đo trước–sau.",
        "Trả lời 'chúng tôi' cho mọi câu hỏi, không làm rõ phần mình trực tiếp thiết kế và triển khai.",
        "Nhầm lẫn giữa CSRF và XSS hoặc không biết ý nghĩa HttpOnly / SameSite.",
        "Bỏ qua edge case mạng lỗi, timeout, empty state và trạng thái lỗi trong câu trả lời thiết kế UI.",
      ],
      checklist: [
        "Chuẩn bị 2 câu chuyện dự án sâu nhất theo khung STAR kèm con số cụ thể (latency, bundle, user).",
        "Ôn lại sơ đồ luồng auth, API contract và cách CI/CD + rollback ở dự án gần nhất.",
        "Rà soát lại từ khóa bắt buộc trong JD (framework, testing, monitoring, state management).",
        "Chuẩn bị 3 câu hỏi ngược cho Tech Lead về kiến trúc repo, review process và mục tiêu 90 ngày.",
        "Kiểm tra micro, mạng và tab demo/portfolio trước buổi phỏng vấn 10 phút.",
        "Đọc lại 3 câu hỏi bạn từng trả lời yếu trong Vault để tránh vấp lại.",
      ],
    },
  },
  {
    slug: "marketing-growth-performance-metrics",
    industry: Industry.MARKETING,
    language: JobLanguage.VI,
    title: "Cẩm nang Phỏng vấn Marketing & Growth: Phễu, KPI và Tối ưu ROI",
    summary:
      "Tổng hợp tư duy đo lường toàn phễu (CAC, LTV, ROAS, Retention), cách thiết kế A/B testing thực chiến và trả lời sắc bén các bài toán phân bổ ngân sách.",
    seoTitle: "Cẩm nang Phỏng vấn Marketing & Growth: Metrics & Case Study",
    seoDescription:
      "Hướng dẫn trả lời phỏng vấn Marketing, Growth và Performance với bộ câu hỏi mẫu, red flags và checklist chuẩn bị.",
    readingTimeMin: 8,
    sortOrder: 2,
    content: {
      keyConcepts: [
        {
          title: "Kinh tế đơn vị: CAC, LTV và Payback Period",
          explanation:
            "Không đánh giá kênh chỉ bằng CPC hay CPL. Cần liên kết chi phí thu hút khách hàng (CAC) với giá trị vòng đời (LTV), tỷ lệ LTV/CAC mục tiêu (>= 3x cho SaaS) và thời gian hoàn vốn.",
        },
        {
          title: "Phễu AARRR & Điểm nghẽn chuyển đổi",
          explanation:
            "Chẩn đoán đúng tầng đang rò rỉ (Acquisition, Activation, Retention, Referral, Revenue) trước khi quyết định đổ thêm ngân sách quảng cáo.",
        },
        {
          title: "Attribution & Đo lường đa kênh",
          explanation:
            "Hiểu giới hạn của last-click attribution, phân biệt dữ liệu nền tảng quảng cáo với CRM/doanh thu thực thu để tránh thổi phồng hiệu quả.",
        },
        {
          title: "Experimentation & A/B Testing",
          explanation:
            "Mỗi thử nghiệm cần giả thuyết rõ, 1 biến số chính, cỡ mẫu tối thiểu và tiêu chí thắng/thua định trước để không kết luận vội theo cảm tính.",
        },
      ],
      commonQuestions: [
        {
          question: "Nếu CAC tăng 35% trong 2 tuần dù ngân sách không đổi, bạn điều tra từ đâu?",
          whatInterviewerTests:
            "Tư duy phân rã metric theo cây nguyên nhân thay vì đoán mò.",
          strongAnswerOutline:
            "Tách công thức CAC = CPM -> CTR -> CVR -> MQL-to-SQL. Kiểm tra bão hòa tần suất/sáng tạo (CTR giảm), cạnh tranh đấu giá (CPM tăng), lỗi landing page/tracking (CVR tụt), hay thay đổi chất lượng tệp.",
          commonPitfall:
            "Đề xuất tắt ngay toàn bộ chiến dịch hoặc tăng ngân sách sang kênh mới mà chưa cô lập tầng bị gãy.",
        },
        {
          question: "Kể về một chiến dịch bạn từng thất bại và bạn đã rút ra điều gì?",
          whatInterviewerTests:
            "Sự trung thực với dữ liệu, tốc độ cắt lỗ và khả năng lặp lại học hỏi.",
          strongAnswerOutline:
            "Nêu rõ giả thuyết ban đầu, ngân sách/mục tiêu, tín hiệu sớm cho thấy không đạt kỳ vọng, quyết định dừng hoặc pivot, và quy trình kiểm chứng bổ sung áp dụng cho chiến dịch sau.",
          commonPitfall:
            "Kể một 'thất bại giả' hoặc đổ lỗi hoàn toàn cho Sales không chốt được lead.",
        },
        {
          question: "Bạn phối hợp với team Sales để nâng chất lượng lead như thế nào?",
          whatInterviewerTests:
            "Khả năng cộng tác liên phòng ban và hướng tới doanh thu thực thay vì vanity metrics.",
          strongAnswerOutline:
            "Thiết lập định nghĩa MQL/SQL và SLA phản hồi chung, đồng bộ lý do rớt deal trên CRM về chiến dịch gốc, và họp review cohort hàng tuần thay vì chỉ báo cáo số lượng lead.",
          commonPitfall:
            "Dừng KPI ở số lượt tải/form điền và coi việc chuyển đổi là trách nhiệm riêng của Sales.",
        },
        {
          question: "Khi có ngân sách hạn chế cho một sản phẩm mới, bạn ưu tiên kênh nào trong 30 ngày đầu?",
          whatInterviewerTests:
            "Khả năng ưu tiên dựa trên hành vi khách hàng và vòng phản hồi nhanh.",
          strongAnswerOutline:
            "Xác định ICP và nơi nhu cầu đã tồn tại (high-intent search, đối tác/community, outbound nhắm chọn). Dành 70% cho kênh kiểm chứng nhanh, 30% thử nghiệm creative/angle để đo Activation sớm.",
          commonPitfall:
            "Rải đều ngân sách ít ỏi ra 5–6 kênh cùng lúc khiến không kênh nào đủ dữ liệu học.",
        },
        {
          question: "Bạn chứng minh hiệu quả của Content/Brand Marketing trước CEO bằng chỉ số nào?",
          whatInterviewerTests:
            "Năng lực kết nối hoạt động dài hạn với ngôn ngữ kinh doanh.",
          strongAnswerOutline:
            "Kết hợp leading indicator (organic share, assisted conversion, branded search lift, tỷ lệ hoàn thành nội dung) với lag indicator (tác động pipeline CRM và giảm CAC theo cohort dài hạn).",
          commonPitfall:
            "Chỉ báo cáo lượt like, view hoặc reach mà không gắn được với chất lượng traffic hay pipeline.",
        },
      ],
      redFlags: [
        "Nhấn mạnh lượt click/impression nhưng không nắm tỷ lệ chuyển đổi hay doanh thu thực.",
        "Không nhớ ngân sách, thời gian chạy hoặc kết quả định lượng của chiến dịch ghi trong CV.",
        "Nói xấu team Sales hoặc Product khi lead không chuyển đổi thành hợp đồng.",
        "Bỏ qua yếu tố tracking/độ sạch dữ liệu khi đề xuất chiến lược attribution.",
      ],
      checklist: [
        "Chuẩn bị bảng số liệu 3 chiến dịch tiêu biểu: ngân sách, CAC/ROAS, conversion lift, bài học.",
        "Nghiên cứu phễu khách hàng, thông điệp chính và kênh đang chạy của công ty ứng tuyển.",
        "Ôn lại sự khác biệt giữa MQL, SQL, CPL, CPA, CAC, LTV và Payback Period.",
        "Chuẩn bị 1 đề xuất cải thiện nhanh (quick win) dựa trên landing page hoặc nội dung công ty.",
        "Rà soát số liệu CRM/tracking bạn trực tiếp cấu hình (GA4, HubSpot, Meta Pixel...).",
        "Đặt 2–3 câu hỏi ngược về mục tiêu doanh thu quý tới và cách team đánh giá hiệu quả kênh.",
      ],
    },
  },
  {
    slug: "sales-b2b-discovery-objection-handling",
    industry: Industry.SALES,
    language: JobLanguage.VI,
    title: "Cẩm nang Phỏng vấn Sales B2B: Discovery, Pipeline & Chốt Deal",
    summary:
      "Khung tư duy giúp ứng viên Sales chứng minh năng lực đạt quota, khai thác nỗi đau khách hàng theo MEDDIC/SPIN và xử lý phản đối về giá thuyết phục.",
    seoTitle: "Cẩm nang Phỏng vấn Sales B2B: Discovery & Xử lý Phản đối",
    seoDescription:
      "Câu hỏi phỏng vấn Sales B2B thực chiến kèm dàn ý trả lời mạnh, lỗi thường gặp và checklist chuẩn bị trước buổi phỏng vấn.",
    readingTimeMin: 8,
    sortOrder: 3,
    content: {
      keyConcepts: [
        {
          title: "Quản trị Pipeline & Dự báo (Forecasting)",
          explanation:
            "Hiểu rõ tỷ lệ chuyển đổi từng giai đoạn, chu kỳ bán hàng trung bình, giá trị hợp đồng (ACV) và lượng pipeline coverage cần duy trì để đạt quota ổn định.",
        },
        {
          title: "Khám phá nhu cầu (Discovery) trước khi pitch",
          explanation:
            "Dùng câu hỏi mở theo SPIN hoặc MEDDIC để bóc tách nỗi đau kinh doanh, tác động tài chính, người ra quyết định (Economic Buyer) và mốc thời gian thật.",
        },
        {
          title: "Xử lý phản đối theo cấu trúc",
          explanation:
            "Đồng cảm và làm rõ nguồn gốc phản đối ('đắt' là vượt ngân sách thật hay chưa thấy ROI) trước khi đưa bằng chứng và đề xuất bước tiếp theo.",
        },
        {
          title: "Tính kỷ luật CRM & Phối hợp nội bộ",
          explanation:
            "Ghi chú chính xác trên CRM, phối hợp chặt với Presales/Customer Success để giữ cam kết bàn giao và mở rộng doanh thu sau bán.",
        },
      ],
      commonQuestions: [
        {
          question: "Khách hàng nói 'Giá bên em cao hơn đối thủ 25%'. Bạn phản hồi thế nào?",
          whatInterviewerTests:
            "Khả năng bảo vệ giá trị, giữ biên lợi nhuận và đặt câu hỏi chẩn đoán thay vì vội giảm giá.",
          strongAnswerOutline:
            "Xác nhận lại mối bận tâm -> hỏi rõ khách hàng đang so sánh trên cùng phạm vi/hỗ trợ/SLA không -> quy đổi chênh lệch 25% sang chi phí rủi ro hoặc thời gian hoàn vốn -> đề xuất điều chỉnh phạm vi/gói thay vì giảm giá vô điều kiện.",
          commonPitfall:
            "Vội vàng xin sếp chiết khấu ngay lập tức hoặc công kích chất lượng sản phẩm của đối thủ.",
        },
        {
          question: "Hãy kể về một deal lớn bạn từng thua và điều bạn thay đổi sau đó.",
          whatInterviewerTests:
            "Tinh thần tự nhìn nhận (coachability) và năng lực rà soát lỗi trong quy trình bán hàng.",
          strongAnswerOutline:
            "Phân tích nguyên nhân thật (thiếu tiếp cận Economic Buyer, không rõ tiêu chí quyết định, đối thủ cài sẵn yêu cầu), mô tả hành động cụ thể đã bổ sung vào checklist discovery ở các deal sau.",
          commonPitfall:
            "Đổ hoàn toàn cho 'giá cao' hoặc 'khách hàng đổi ý' mà không chỉ ra lỗ hổng quy trình của bản thân.",
        },
        {
          question: "Tỷ lệ đạt quota 4 quý gần nhất của bạn là bao nhiêu và động lực từ đâu?",
          whatInterviewerTests:
            "Tính xác thực, độ ổn định của kết quả và khả năng lặp lại thành công.",
          strongAnswerOutline:
            "Nêu rõ chỉ tiêu, % hoàn thành từng quý, cơ cấu giữa khách hàng mới và gia hạn, cùng thói quen săn lead/follow-up giúp tạo pipeline đều đặn.",
          commonPitfall:
            "Nói chung chung 'luôn đạt tốt' hoặc chỉ dựa vào 1 deal may mắn chiếm 90% doanh số năm.",
        },
        {
          question: "Làm sao biết một cơ hội trong pipeline có 'ảo' hay không?",
          whatInterviewerTests:
            "Kỷ luật qualify deal và độ chính xác khi forecast với quản lý.",
          strongAnswerOutline:
            "Kiểm tra 4 dấu hiệu: đã có sự kiện buộc phải hành động (compelling event) chưa, đã tiếp xúc người duyệt ngân sách chưa, có next step lịch hẹn rõ ràng không, và khách đã đầu tư nguồn lực tham gia POC/đánh giá chưa.",
          commonPitfall:
            "Đánh giá lạc quan chỉ vì khách hàng 'rất thích sản phẩm' hoặc 'hẹn tuần sau gọi lại'.",
        },
        {
          question: "Trong 30–60–90 ngày đầu nhận việc, bạn xây dựng pipeline mới bằng cách nào?",
          whatInterviewerTests:
            "Tư duy chủ động, khả năng học sản phẩm nhanh và kế hoạch hành động thực tế.",
          strongAnswerOutline:
            "30 ngày: học ICP, case study, nghe call mẫu và kiểm kê danh sách tài khoản nóng. 60 ngày: triển khai chuỗi tiếp cận đa kênh, thực hiện discovery và tạo cơ hội đạt chuẩn. 90 ngày: tối ưu kịch bản chuyển đổi và đóng deal đầu tiên.",
          commonPitfall:
            "Nói sẽ 'dành 3 tháng đầu chỉ để đọc tài liệu' mà không có đầu ra pipeline cụ thể.",
        },
      ],
      redFlags: [
        "Không nhớ được ACV, chu kỳ bán hàng hoặc tỷ lệ chuyển đổi pipeline của chính mình.",
        "Tập trung nói về tính năng sản phẩm thay vì nỗi đau và ROI của khách hàng.",
        "Có xu hướng dùng chiết khấu làm công cụ duy nhất để chốt deal.",
        "Không đặt câu hỏi ngược để xác nhận lại mục tiêu, quota và ICP của công ty.",
      ],
      checklist: [
        "Ghi ra số liệu: quota attainment, deal lớn nhất, ACV trung bình, chu kỳ bán hàng.",
        "Chuẩn bị 1 câu chuyện thắng deal và 1 câu chuyện thua deal có chiều sâu bài học.",
        "Tìm hiểu mô hình định giá, nhóm khách hàng mục tiêu và đối thủ chính của công ty.",
        "Luyện trước 1 màn role-play xử lý phản đối về giá trong 90 giây.",
        "Chuẩn bị câu hỏi ngược về tỷ lệ đạt quota hiện tại của team và nguồn lead (inbound/outbound).",
        "Kiểm tra thái độ năng lượng, rõ ràng và súc tích như khi đang gọi với khách hàng cấp quản lý.",
      ],
    },
  },
  {
    slug: "finance-fpna-modeling-variance",
    industry: Industry.FINANCE,
    language: JobLanguage.VI,
    title: "Cẩm nang Phỏng vấn Tài chính & FP&A: Modeling, Variance & Dòng tiền",
    summary:
      "Tập trung vào bản chất 3 báo cáo tài chính, phân tích chênh lệch ngân sách (budget vs actual), kiểm soát dòng tiền và kỹ năng trình bày cho ban điều hành.",
    seoTitle: "Cẩm nang Phỏng vấn Finance & FP&A: Báo cáo & Phân tích",
    seoDescription:
      "Tổng hợp câu hỏi phỏng vấn Tài chính / FP&A thực chiến, khung trả lời rõ logic số liệu, red flags và checklist trước buổi phỏng vấn.",
    readingTimeMin: 9,
    sortOrder: 4,
    content: {
      keyConcepts: [
        {
          title: "Liên kết 3 Báo cáo Tài chính",
          explanation:
            "Hiểu rõ một nghiệp vụ (vd: khấu hao, công nợ phải thu, tồn kho) tác động xuyên suốt giữa Kết quả kinh doanh (P&L), Bảng cân đối kế toán và Lưu chuyển tiền tệ.",
        },
        {
          title: "Phân tích Chênh lệch (Variance Analysis)",
          explanation:
            "Tách biến động doanh thu/chi phí thành yếu tố giá (Price), sản lượng (Volume) và cơ cấu (Mix), sau đó gắn với quyết định hành động của phòng ban vận hành.",
        },
        {
          title: "Quản trị Vốn lưu động & Dòng tiền",
          explanation:
            "Phân biệt lợi nhuận kế toán với tiền mặt thực tế thông qua DSO, DPO, DIO và dự báo dòng tiền 13 tuần (13-week cash flow forecast).",
        },
        {
          title: "Financial Modeling & Kiểm tra độ nhạy",
          explanation:
            "Xây dựng mô hình minh bạch (tách Assumptions / Calculations / Outputs), có scenario Base/Bull/Bear và công thức kiểm tra cân đối tự động.",
        },
      ],
      commonQuestions: [
        {
          question: "Một công ty có lợi nhuận ròng tăng 20% nhưng dòng tiền hoạt động lại âm. Vì sao?",
          whatInterviewerTests:
            "Hiểu sâu sự khác biệt giữa dồn tích (accrual) và tiền mặt cùng quản trị vốn lưu động.",
          strongAnswerOutline:
            "Nêu 3 nguyên nhân phổ biến: phải thu tăng mạnh do nới công nợ (DSO cao), tồn kho tích trữ quá mức (DIO tăng), hoặc thanh toán trước cho nhà cung cấp / giảm phải trả (DPO giảm). Đề xuất kiểm tra cash conversion cycle để khoanh vùng.",
          commonPitfall:
            "Nhầm lẫn giữa dòng tiền đầu tư (CapEx) với dòng tiền hoạt động hoặc chỉ nêu chung chung là 'do chi phí ẩn'.",
        },
        {
          question: "Nếu doanh thu tháng này thấp hơn kế hoạch 12%, bạn trình bày báo cáo Variance cho CFO thế nào?",
          whatInterviewerTests:
            "Tư duy phân tích nguyên nhân gốc và khả năng storytelling bằng số liệu cho cấp điều hành.",
          strongAnswerOutline:
            "Đi từ kết luận lớn nhất (tác động lên EBITDA và tiền mặt) -> phân rã theo Price / Volume / Mix và theo dòng sản phẩm/khu vực -> chỉ ra nguyên nhân kiểm soát được vs mùa vụ -> đề xuất kịch bản điều chỉnh chi phí/mục tiêu quý.",
          commonPitfall:
            "Đọc lại nguyên bảng số liệu tăng giảm từng dòng mà không giải thích nguyên nhân hay khuyến nghị hành động.",
        },
        {
          question: "Tác động lên 3 báo cáo tài chính khi chi phí khấu hao tăng thêm 10 tỷ đồng (thuế suất 20%)?",
          whatInterviewerTests:
            "Kiến thức nền tảng kế toán–tài chính có vững và phản xạ nhanh không.",
          strongAnswerOutline:
            "P&L: chi phí tăng 10 tỷ -> EBIT giảm 10 tỷ -> thuế giảm 2 tỷ -> Lợi nhuận sau thuế giảm 8 tỷ. Cash Flow: bắt đầu từ LNST -8 tỷ, cộng lại chi phí không bằng tiền +10 tỷ -> tiền mặt tăng +2 tỷ (tấm chắn thuế). Balance Sheet: tiền +2, tài sản cố định ròng -10 (tổng tài sản -8); vốn chủ sở hữu (lợi nhuận giữ lại) -8 -> cân đối.",
          commonPitfall:
            "Quên tấm chắn thuế hoặc quên kiểm tra hai vế Bảng cân đối kế toán sau nghiệp vụ.",
        },
        {
          question: "Bạn xây dựng mô hình dự báo (Excel/BI) sao cho người khác dễ kiểm tra và ít lỗi?",
          whatInterviewerTests:
            "Kỷ luật vận hành mô hình tài chính chuẩn doanh nghiệp.",
          strongAnswerOutline:
            "Tách rõ tab đầu vào (giả định tô màu riêng), không hardcode số trong công thức, thêm hàng kiểm tra cân đối/tổng (sanity checks), ghi chú nguồn dữ liệu và lưu phiên bản theo kỳ đóng sổ.",
          commonPitfall:
            "Trộn lẫn dữ liệu thực tế, công thức và giả định trên cùng một vùng bảng khó audit.",
        },
        {
          question: "Kể về lần bạn thuyết phục một bộ phận khác (Sales/Ops) thay đổi quyết định dựa trên phân tích tài chính.",
          whatInterviewerTests:
            "Năng lực đối tác kinh doanh (Finance Business Partnering) thay vì chỉ làm báo cáo thụ động.",
          strongAnswerOutline:
            "Nêu rõ bài toán kinh doanh (vd: chiết khấu quá sâu hoặc mở rộng tồn kho), mô hình cho thấy rủi ro biên lợi nhuận/tiền mặt, cách trao đổi bằng ngôn ngữ dễ hiểu của phòng ban đó và kết quả tài chính đạt được.",
          commonPitfall:
            "Đóng vai 'người gác cổng nói không' cứng nhắc mà không đề xuất phương án thay thế khả thi.",
        },
      ],
      redFlags: [
        "Sai liên kết cơ bản giữa lợi nhuận kế toán, khấu hao và dòng tiền.",
        "Chỉ nhắc tới kỹ năng Excel/SQL mà không giải thích được ý nghĩa kinh doanh của con số.",
        "Không nhắc tới bước kiểm tra chéo dữ liệu (reconciliation) trước khi gửi báo cáo lãnh đạo.",
        "Tránh né con số tác động khi nói về thành tích tối ưu chi phí hoặc dự báo.",
      ],
      checklist: [
        "Ôn kỹ liên kết 3 báo cáo tài chính qua 3 tình huống: khấu hao, hàng tồn kho, doanh thu trả trước.",
        "Chuẩn bị 1 ví dụ mô hình hoặc báo cáo tự động hóa đã giúp tiết kiệm giờ làm / giảm sai số.",
        "Rà soát các KPI đặc thù của ngành công ty (gross margin, EBITDA, AR aging, burn rate).",
        "Kiểm tra lại chứng chỉ và công cụ ghi trong CV (Excel, Power Query, SQL, ERP, CPA/CFA/ACCA nếu có).",
        "Luyện trình bày một phân tích chênh lệch gói gọn trong 2 phút theo cấu trúc Conclusion First.",
        "Chuẩn bị câu hỏi ngược về chu kỳ lập ngân sách, mức độ tự động hóa ERP và ưu tiên của CFO.",
      ],
    },
  },
  {
    slug: "product-management-prioritization-metrics",
    industry: Industry.PRODUCT,
    language: JobLanguage.VI,
    title: "Cẩm nang Phỏng vấn Product Management: Ưu tiên hóa, Discovery & Metrics",
    summary:
      "Hướng dẫn trả lời các câu hỏi đặc trưng của PM: chọn North Star Metric, xử lý xung đột stakeholder, cắt phạm vi MVP và phân tích bài toán Product Sense.",
    seoTitle: "Cẩm nang Phỏng vấn Product Management: Strategy & Metrics",
    seoDescription:
      "Bộ câu hỏi mẫu Product Manager về prioritization, product sense, metrics và cộng tác Engineering/Design kèm lỗi cần tránh.",
    readingTimeMin: 9,
    sortOrder: 5,
    content: {
      keyConcepts: [
        {
          title: "Outcome hơn Output",
          explanation:
            "Đo thành công bằng sự thay đổi hành vi người dùng và giá trị kinh doanh (retention, activation, revenue) thay vì số lượng tính năng đã ra mắt.",
        },
        {
          title: "North Star Metric & Guardrail Metrics",
          explanation:
            "Mỗi sản phẩm cần một chỉ số dẫn đường phản ánh giá trị cốt lõi, đi kèm guardrail metric để ngăn tối ưu cục bộ làm hại trải nghiệm hoặc doanh thu.",
        },
        {
          title: "Khung Ưu tiên hóa có bối cảnh",
          explanation:
            "Các khung RICE, ICE hay Impact–Effort chỉ là công cụ đối thoại; quyết định cuối phải neo vào chiến lược hiện tại, chi phí cơ hội và rủi ro kỹ thuật.",
        },
        {
          title: "Discovery liên tục & Kiểm chứng giả thuyết",
          explanation:
            "Kết hợp dữ liệu định lượng (funnel, cohort) với phỏng vấn định tính để giảm rủi ro xây đúng thứ không ai cần trước khi tiêu tốn sprint của Engineering.",
        },
      ],
      commonQuestions: [
        {
          question: "Tỷ lệ kích hoạt (Activation) của tính năng mới giảm 15% sau release. Bạn xử lý thế nào?",
          whatInterviewerTests:
            "Phản xạ điều tra có hệ thống, phân tách lỗi kỹ thuật với lỗi trải nghiệm/tệp người dùng.",
          strongAnswerOutline:
            "Xác nhận tính toàn vẹn của event tracking -> kiểm tra log lỗi/regression sau deploy -> phân đoạn theo nền tảng, nguồn traffic, user mới/cũ -> đối chiếu từng bước funnel và feedback hỗ trợ -> đề xuất rollback, hotfix hoặc thử nghiệm lại.",
          commonPitfall:
            "Lập tức đưa ra giải pháp sửa giao diện mà chưa kiểm tra tracking hay lỗi phát hành.",
        },
        {
          question: "Sales yêu cầu tính năng A gấp để chốt deal lớn, nhưng roadmap quý đang ưu tiên B. Bạn làm sao?",
          whatInterviewerTests:
            "Kỹ năng thương lượng dựa trên dữ liệu và giữ định hướng sản phẩm trước áp lực.",
          strongAnswerOutline:
            "Lắng nghe bối cảnh thật của deal (giá trị, rủi ro mất khách, tính lặp lại cho các khách khác) -> đánh giá chi phí trễ B -> tìm phương án trung gian (workaround tạm, chia nhỏ phạm vi, cam kết mốc thực tế) và thống nhất minh bạch cùng leadership.",
          commonPitfall:
            "Từ chối cứng nhắc dựa trên roadmap hoặc chiều lòng hoàn toàn khiến sản phẩm thành hàng gia công đơn lẻ.",
        },
        {
          question: "Thiết kế một cải tiến cho sản phẩm bạn yêu thích và cách đo thành công.",
          whatInterviewerTests:
            "Tư duy Product Sense: từ mục tiêu -> phân khúc người dùng -> nỗi đau -> giải pháp -> đánh đổi.",
          strongAnswerOutline:
            "Xác định mục tiêu sản phẩm -> chọn 1 nhóm người dùng cụ thể -> nêu nỗi đau lớn nhất -> đề xuất 2–3 ý tưởng và chọn 1 MVP nhỏ gọn -> chốt metric thành công, guardrail và rủi ro chính.",
          commonPitfall:
            "Nhảy ngay vào kể tính năng hay ho mà không xác định phân khúc người dùng hay mục tiêu kinh doanh.",
        },
        {
          question: "Kể về một tính năng bạn đã quyết định CẮT BỎ hoặc trì hoãn dù team đã chuẩn bị.",
          whatInterviewerTests:
            "Bản lĩnh đánh đổi và sự nhạy bén với chi phí cơ hội.",
          strongAnswerOutline:
            "Nêu rõ bằng chứng khiến bạn dừng lại (kết quả prototype/phỏng vấn, rủi ro bảo trì vượt lợi ích), cách truyền thông để team vẫn đồng thuận và kết quả tích cực nhờ dồn nguồn lực cho hạng mục tốt hơn.",
          commonPitfall:
            "Chỉ kể về thành công ra mắt tính năng, không có tư duy loại bỏ lãng phí.",
        },
        {
          question: "Bạn làm việc thế nào với Tech Lead khi estimation quá cao so với deadline mong muốn?",
          whatInterviewerTests:
            "Khả năng hợp tác tôn trọng chuyên môn kỹ thuật và kỹ năng cắt phạm vi (de-scoping).",
          strongAnswerOutline:
            "Hiểu rõ phần nào tốn công nhất (tech debt, tích hợp bên thứ ba, edge case) -> tách yêu cầu Must-have vs Nice-to-have cho V1 -> bảo vệ chất lượng lõi thay vì ép deadline làm tăng lỗi production.",
          commonPitfall:
            "Gây áp lực buộc Engineering cắt giảm thời gian test hoặc tự ước lượng thay kỹ sư.",
        },
      ],
      redFlags: [
        "Nhắc tên khung lý thuyết (RICE, Kano) nhưng không gắn với tình huống và đánh đổi thực tế.",
        "Chỉ đo thành công bằng tiến độ release thay vì hành vi người dùng hay chỉ số kinh doanh.",
        "Không có ví dụ cụ thể về cách nói 'không' khéo léo với stakeholder cấp cao.",
        "Bỏ qua guardrail metrics và rủi ro vận hành khi đề xuất giải pháp mới.",
      ],
      checklist: [
        "Trải nghiệm trực tiếp sản phẩm của công ty ứng tuyển và ghi lại 2 điểm ma sát kèm giả thuyết.",
        "Chuẩn bị 2 case study theo cấu trúc: vấn đề -> dữ liệu -> quyết định đánh đổi -> tác động.",
        "Ôn cách tính và ý nghĩa retention cohort, funnel conversion, DAU/MAU và payback.",
        "Luyện 1 bài toán Product Sense và 1 bài toán điều tra sụt giảm metric trong 5 phút.",
        "Rà soát cách bạn phối hợp với Design, Engineering và CS trong chu kỳ discovery/delivery.",
        "Chuẩn bị câu hỏi ngược về cấu trúc squad, mục tiêu quý tới và mức độ tự chủ của PM.",
      ],
    },
  },
  {
    slug: "hr-talent-acquisition-business-partnering",
    industry: Industry.HR,
    language: JobLanguage.VI,
    title: "Cẩm nang Phỏng vấn HR, Talent Acquisition & HRBP Thực chiến",
    summary:
      "Định hướng trả lời sắc bén về chỉ số tuyển dụng (Time-to-fill, Quality of Hire), xây dựng quan hệ với Hiring Manager, giữ chân nhân tài và xử lý xung đột nội bộ.",
    seoTitle: "Cẩm nang Phỏng vấn HR & Talent Acquisition: Metrics & Tình huống",
    seoDescription:
      "Câu hỏi phỏng vấn HR, TA và HRBP kèm cấu trúc trả lời chuyên nghiệp, red flags và checklist chuẩn bị trước giờ phỏng vấn.",
    readingTimeMin: 8,
    sortOrder: 6,
    content: {
      keyConcepts: [
        {
          title: "HR Metrics gắn với Kinh doanh",
          explanation:
            "Quản trị bằng dữ liệu: Time-to-fill, Time-to-hire, Offer Acceptance Rate, Quality of Hire, tỷ lệ nghỉ việc tự nguyện (turnover) và chi phí tuyển dụng mỗi nhân sự.",
        },
        {
          title: "Tư vấn cho Hiring Manager (Intake & Calibration)",
          explanation:
            "Chủ động hiệu chỉnh chân dung ứng viên, khung lương thị trường và tiêu chí chấm ngay từ buổi kick-off để tránh tuyển lại nhiều vòng tốn thời gian.",
        },
        {
          title: "Trải nghiệm Ứng viên & Nhân viên (EX/CX)",
          explanation:
            "Giữ nhịp phản hồi minh bạch, quy trình onboarding có cấu trúc 30–60–90 ngày để rút ngắn thời gian nhân sự mới đóng góp hiệu quả.",
        },
        {
          title: "Tuân thủ Lao động & Bảo mật Thông tin",
          explanation:
            "Nắm chắc các nguyên tắc công bằng, bảo vệ dữ liệu nhân sự và quy định luật lao động khi xử lý kỷ luật, chấm dứt hợp đồng hoặc đánh giá hiệu suất.",
        },
      ],
      commonQuestions: [
        {
          question: "Một vị trí khó đã mở 45 ngày chưa có ứng viên đạt. Bạn chẩn đoán và xử lý thế nào?",
          whatInterviewerTests:
            "Tư duy phân tích phễu tuyển dụng và bản lĩnh tư vấn ngược lại cho Hiring Manager.",
          strongAnswerOutline:
            "Rà soát tỷ lệ rớt ở từng bước: ít hồ sơ (kênh sourcing/EVP/range lương), rớt vòng CV (JD mơ hồ), rớt vòng chuyên môn (lệch tiêu chí calibration), hay rớt offer (tốc độ phản hồi/comp package). Mang dữ liệu thị trường họp lại với Hiring Manager để điều chỉnh.",
          commonPitfall:
            "Chỉ đăng thêm tin tuyển dụng hoặc hạ chuẩn tùy tiện mà không phân tích điểm gãy của phễu.",
        },
        {
          question: "Tỷ lệ nghỉ việc ở một bộ phận tăng gấp đôi trong 6 tháng. Bạn tiếp cận ra sao?",
          whatInterviewerTests:
            "Năng lực HRBP chẩn đoán nguyên nhân hệ thống thay vì xử lý phần ngọn.",
          strongAnswerOutline:
            "Phân tích dữ liệu exit interview, thâm niên nhóm nghỉ việc (mới vào hay nhân sự lõi), khảo sát ẩn danh và trao đổi riêng với quản lý trực tiếp. Tách nguyên nhân: tải công việc, lương thưởng, phong cách quản lý hay thiếu lộ trình phát triển.",
          commonPitfall:
            "Kết luận vội rằng 'do lương thấp' hoặc tổ chức tiệc gắn kết ngay mà chưa điều tra dữ liệu.",
        },
        {
          question: "Hai nhân sự chủ chốt mâu thuẫn gay gắt ảnh hưởng tiến độ dự án. Bạn can thiệp thế nào?",
          whatInterviewerTests:
            "Sự trung lập, kỹ năng lắng nghe và giải quyết vấn đề hướng về mục tiêu chung.",
          strongAnswerOutline:
            "Lắng nghe riêng từng bên để nắm sự việc tách khỏi cảm xúc -> tổ chức buổi đối thoại có quy tắc tập trung vào công việc/kết quả -> thống nhất cam kết hành vi và lịch theo dõi cùng quản lý trực tiếp.",
          commonPitfall:
            "Đứng về một phía trước khi thu thập đủ thông tin hoặc né tránh không đặt mốc theo dõi.",
        },
        {
          question: "Làm sao thuyết phục ứng viên giỏi chấp nhận offer khi công ty không trả mức lương cao nhất thị trường?",
          whatInterviewerTests:
            "Kỹ năng hiểu động lực ứng viên và bán tổng giá trị đãi ngộ (Total Rewards).",
          strongAnswerOutline:
            "Khai thác động lực thực sự từ đầu (bài toán thử thách, người dẫn dắt, cơ hội học, linh hoạt) -> trình bày gói tổng thể gồm thưởng, review định kỳ, văn hóa và lộ trình phát triển rõ ràng -> rút ngắn tốc độ phản hồi để giữ nhiệt.",
          commonPitfall:
            "Lặp lại khẩu hiệu 'môi trường như gia đình' chung chung thiếu bằng chứng cụ thể.",
        },
        {
          question: "Kể về một sáng kiến HR bạn triển khai có tác động đo lường được.",
          whatInterviewerTests:
            "Tư duy hướng kết quả và khả năng chứng minh giá trị của bộ phận Nhân sự.",
          strongAnswerOutline:
            "Trình bày vấn đề trước đó (vd: tỷ lệ rớt offer cao hoặc onboarding rời rạc), hành động cụ thể (chuẩn hóa scorecard phỏng vấn, checklist 30–60–90 ngày) và số liệu cải thiện sau triển khai.",
          commonPitfall:
            "Chỉ liệt kê hoạt động hành chính đã làm mà không nêu trước/sau cải thiện bao nhiêu.",
        },
      ],
      redFlags: [
        "Thiếu nhạy cảm bảo mật khi kể ví dụ về nhân viên/công ty cũ (nêu tên hoặc thông tin định danh).",
        "Không theo dõi được bất kỳ chỉ số phễu tuyển dụng hay retention nào của mình.",
        "Tránh xung đột hoặc chỉ đóng vai trò thực thi giấy tờ thụ động.",
        "Bỏ qua yếu tố pháp lý/quy trình khi xử lý tình huống sa thải hoặc kỷ luật.",
      ],
      checklist: [
        "Chuẩn bị các con số: số lượng tuyển thành công, Time-to-fill trung bình, Offer Acceptance Rate.",
        "Tìm hiểu quy mô nhân sự, tốc độ mở rộng và văn hóa công ty ứng tuyển qua kênh công khai.",
        "Ôn lại quy định lao động cơ bản liên quan đến thử việc, hợp đồng và chấm dứt hợp đồng.",
        "Luyện 2 tình huống STAR về xử lý Hiring Manager khó tính và giữ chân nhân sự quan trọng.",
        "Đảm bảo mọi câu chuyện thực tế đều đã ẩn danh thông tin nhạy cảm.",
        "Chuẩn bị câu hỏi ngược về mục tiêu tuyển dụng năm nay và ưu tiên lớn nhất của Head of HR.",
      ],
    },
  },
  {
    slug: "operations-supply-chain-process-kpi",
    industry: Industry.OPERATIONS,
    language: JobLanguage.VI,
    title: "Cẩm nang Phỏng vấn Operations & Supply Chain: Tối ưu Quy trình & SLA",
    summary:
      "Hệ thống kiến thức giải quyết nút thắt cổ chai, kiểm soát chất lượng, SLA, tồn kho an toàn và cách chứng minh hiệu quả cải tiến chi phí vận hành.",
    seoTitle: "Cẩm nang Phỏng vấn Operations & Supply Chain: KPI & Quy trình",
    seoDescription:
      "Bộ câu hỏi phỏng vấn Vận hành & Chuỗi cung ứng thực chiến về SLA, bottleneck, kiểm soát rủi ro và tối ưu chi phí.",
    readingTimeMin: 8,
    sortOrder: 7,
    content: {
      keyConcepts: [
        {
          title: "Quản trị SLA, Lead Time & Bottleneck",
          explanation:
            "Xác định điểm nghẽn có công suất thấp nhất trên toàn chuỗi giá trị (Theory of Constraints) thay vì tối ưu cục bộ từng khâu.",
        },
        {
          title: "Cân bằng Chi phí – Tốc độ – Chất lượng",
          explanation:
            "Mọi quyết định vận hành là bài toán đánh đổi: tồn kho an toàn cao giúp giảm đứt hàng nhưng đọng vốn; tăng tốc giao hàng có thể làm đội chi phí hoặc tỷ lệ lỗi.",
        },
        {
          title: "Chuẩn hóa SOP & Kiểm soát Lỗi (QA/Error Rate)",
          explanation:
            "Thiết kế quy trình rõ người chịu trách nhiệm (RACI), checklist kiểm soát tại điểm rủi ro cao và cơ chế tự động cảnh báo khi lệch ngưỡng.",
        },
        {
          title: "Quản trị Nhà cung cấp & Kế hoạch Dự phòng",
          explanation:
            "Đánh giá vendor theo OTIF (On-Time In-Full), chất lượng và chi phí; luôn có phương án B cho mắt xích đơn lẻ (single point of failure).",
        },
      ],
      commonQuestions: [
        {
          question: "Tỷ lệ giao hàng/xử lý đúng hạn (SLA) tụt từ 96% xuống 82% trong tuần cao điểm. Bạn xử lý ngay thế nào?",
          whatInterviewerTests:
            "Bản lĩnh xử lý khủng hoảng ngắn hạn song song tìm nguyên nhân gốc dài hạn.",
          strongAnswerOutline:
            "Ngắn hạn (24h): cô lập khâu nghẽn, ưu tiên đơn/ticket rủi ro cao, điều phối nguồn lực tạm thời và thông báo chủ động cho stakeholder. Dài hạn: phân tích dữ liệu (dự báo nhu cầu lệch, thiếu nhân sự, lỗi hệ thống hay vendor chậm) và thêm buffer/SOP phòng ngừa.",
          commonPitfall:
            "Chỉ tìm giải pháp sửa quy trình mất 2 tháng mà quên phương án giải cứu backlog hiện tại.",
        },
        {
          question: "Kể về một quy trình bạn từng tái thiết kế để giảm chi phí hoặc thời gian xử lý.",
          whatInterviewerTests:
            "Tư duy cải tiến liên tục dựa trên dữ liệu và khả năng chuẩn hóa để mở rộng.",
          strongAnswerOutline:
            "Mô tả baseline trước cải tiến -> bản đồ quy trình hiện trạng và bước lãng phí -> thay đổi cụ thể (bỏ duyệt thừa, gom lô, tự động hóa) -> số liệu tiết kiệm giờ công/chi phí/tỷ lệ lỗi -> cách duy trì tuân thủ sau khi bàn giao.",
          commonPitfall:
            "Kể chung chung 'làm việc nhanh hơn' mà không có baseline, con số hay bước duy trì.",
        },
        {
          question: "Nếu một nhà cung cấp quan trọng báo trễ hàng 2 tuần, bạn ứng phó ra sao?",
          whatInterviewerTests:
            "Khả năng quản trị rủi ro chuỗi cung ứng và phối hợp liên phòng ban.",
          strongAnswerOutline:
            "Đánh giá lượng tồn kho khả dụng (days of cover) và đơn bị ảnh hưởng -> kích hoạt nguồn thay thế hoặc chia lô vận chuyển nhanh cho nhóm SKU ưu tiên -> cập nhật sớm cho Sales/CS để điều chỉnh kỳ vọng khách -> họp hậu kiểm và đa dạng hóa vendor.",
          commonPitfall:
            "Chờ đến khi đứt hàng hoàn toàn mới báo cho ban quản lý hoặc chỉ gọi điện thúc giục một vendor duy nhất.",
        },
        {
          question: "Bạn xây dựng dashboard theo dõi vận hành hàng ngày gồm những chỉ số nào?",
          whatInterviewerTests:
            "Khả năng chọn đúng KPI dẫn dắt (leading) và kết quả (lagging) để ra quyết định nhanh.",
          strongAnswerOutline:
            "Chia 3 nhóm: hiệu suất xử lý (throughput, cycle time, SLA/OTIF), chất lượng (error rate, rework, hoàn trả), và chi phí (cost per order/unit). Thiết lập ngưỡng cảnh báo đỏ/vàng gắn với người xử lý cụ thể.",
          commonPitfall:
            "Đưa vào 20–30 chỉ số dàn trải không gắn với hành động khi có sai lệch.",
        },
        {
          question: "Làm sao khiến đội vận hành tuyến đầu tuân thủ quy trình mới khi họ quen làm kiểu cũ?",
          whatInterviewerTests:
            "Kỹ năng quản trị thay đổi thực tế trên hiện trường.",
          strongAnswerOutline:
            "Lắng nghe khó khăn thật của người trực tiếp làm -> thử nghiệm pilot ở 1 nhóm nhỏ để tinh chỉnh -> giải thích lợi ích giảm sai sót/giảm làm lại cho chính họ -> đào tạo ngắn gọn, làm checklist trực quan và ghi nhận sớm người làm đúng.",
          commonPitfall:
            "Ban hành email quy định rồi áp dụng chế tài ngay mà không thử nghiệm hay lấy phản hồi hiện trường.",
        },
      ],
      redFlags: [
        "Không đo được baseline trước/sau khi mô tả dự án cải tiến quy trình.",
        "Chỉ nhắc tới kiểm soát chi phí mà bỏ quên chất lượng dịch vụ hay độ bền của team tuyến đầu.",
        "Không có phương án dự phòng cho rủi ro nhà cung cấp hoặc biến động nhu cầu cao điểm.",
        "Đổ lỗi cho 'con người thiếu ý thức' thay vì xem lại thiết kế quy trình dễ gây sai sót.",
      ],
      checklist: [
        "Chuẩn bị 2 câu chuyện cải tiến quy trình kèm metric cụ thể (SLA, cycle time, error rate, cost/unit).",
        "Nắm rõ sự khác biệt giữa OTIF, Lead Time, Cycle Time, Capacity Utilization và Days of Cover.",
        "Tìm hiểu mô hình vận hành đặc thù của công ty (fulfillment, SaaS ops, logistics, dịch vụ...).",
        "Ôn lại công cụ phân tích dữ liệu bạn từng dùng thực chiến (Excel, SQL, Looker/Power BI, ERP/WMS).",
        "Luyện trả lời theo 2 tầng: giải pháp dập lửa ngắn hạn và khắc phục gốc dài hạn.",
        "Chuẩn bị câu hỏi ngược về nút thắt lớn nhất hiện tại và mục tiêu KPI quý tới của phòng Operations.",
      ],
    },
  },
];

export async function seedGuides(prisma: PrismaClient): Promise<number> {
  for (const guide of GUIDE_SEEDS) {
    const validatedContent = guideContentSchema.parse(guide.content);
    const contentJson = validatedContent as unknown as Prisma.InputJsonValue;

    await prisma.guideTopic.upsert({
      where: { slug: guide.slug },
      update: {
        industry: guide.industry,
        language: guide.language,
        title: guide.title,
        summary: guide.summary,
        seoTitle: guide.seoTitle,
        seoDescription: guide.seoDescription,
        readingTimeMin: guide.readingTimeMin,
        contentJson,
        sortOrder: guide.sortOrder,
      },
      create: {
        slug: guide.slug,
        industry: guide.industry,
        language: guide.language,
        title: guide.title,
        summary: guide.summary,
        seoTitle: guide.seoTitle,
        seoDescription: guide.seoDescription,
        readingTimeMin: guide.readingTimeMin,
        contentJson,
        sortOrder: guide.sortOrder,
      },
    });
  }

  return GUIDE_SEEDS.length;
}
