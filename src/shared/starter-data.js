/**
 * Starter decks and vocabulary cards for immediate onboarding & testing.
 */

export const STARTER_DECKS = [
  { id: "deck-default", name: "Mặc định", color: "#4F46E5", description: "Từ vựng lưu nhanh từ web" },
  { id: "deck-daily", name: "Giao tiếp hằng ngày", color: "#0EA5E9", description: "Từ và cụm từ thông dụng mỗi ngày" },
  { id: "deck-tech", name: "Công việc & IT", color: "#10B981", description: "Từ vựng công nghệ, kỹ thuật & công sở" },
  { id: "deck-ielts", name: "IELTS & Học thuật", color: "#8B5CF6", description: "Từ vựng nâng cao thường gặp" }
];

export const STARTER_CARDS = [
  {
    word: "resilient",
    meaning: "kiên cường, có khả năng phục hồi nhanh",
    phonetic: "/rɪˈzɪliənt/",
    pos: "adjective",
    deckId: "deck-ielts",
    tags: ["ielts", "personality"],
    examples: [
      {
        en: "She remained resilient despite the setbacks.",
        vi: "Cô ấy vẫn kiên cường bất chấp những trở ngại."
      }
    ],
    notes: "Thường đi với 'to' hoặc dùng trong văn nói/viết về tinh thần vượt khó."
  },
  {
    word: "ubiquitous",
    meaning: "có mặt ở khắp mọi nơi, phổ biến rộng rãi",
    phonetic: "/juːˈbɪk.wɪ.təs/",
    pos: "adjective",
    deckId: "deck-ielts",
    tags: ["ielts", "academic"],
    examples: [
      {
        en: "Smartphones have become ubiquitous in modern life.",
        vi: "Điện thoại thông minh đã trở nên phổ biến ở khắp mọi nơi trong cuộc sống hiện đại."
      }
    ],
    notes: ""
  },
  {
    word: "implement",
    meaning: "triển khai, thực hiện, áp dụng",
    phonetic: "/ˈɪm.plɪ.ment/",
    pos: "verb",
    deckId: "deck-tech",
    tags: ["it", "work"],
    examples: [
      {
        en: "We need to implement a caching layer to reduce latency.",
        vi: "Chúng ta cần triển khai một lớp bộ nhớ đệm để giảm độ trễ."
      }
    ],
    notes: ""
  },
  {
    word: "scalable",
    meaning: "có khả năng mở rộng quy mô",
    phonetic: "/ˈskeɪ.lə.bəl/",
    pos: "adjective",
    deckId: "deck-tech",
    tags: ["it", "architecture"],
    examples: [
      {
        en: "They designed a scalable backend for millions of users.",
        vi: "Họ đã thiết kế một hệ thống backend có khả năng mở rộng cho hàng triệu người dùng."
      }
    ],
    notes: ""
  },
  {
    word: "collaborate",
    meaning: "hợp tác, cộng tác",
    phonetic: "/kəˈlæb.ə.reɪt/",
    pos: "verb",
    deckId: "deck-tech",
    tags: ["work", "communication"],
    examples: [
      {
        en: "Designers and engineers collaborate closely on every sprint.",
        vi: "Các nhà thiết kế và kỹ sư hợp tác chặt chẽ trong mỗi giai đoạn."
      }
    ],
    notes: ""
  },
  {
    word: "figure out",
    meaning: "tìm ra, hiểu ra cách giải quyết",
    phonetic: "/ˈfɪɡ.jər aʊt/",
    pos: "phrase",
    deckId: "deck-daily",
    tags: ["phrasal-verb", "daily"],
    examples: [
      {
        en: "I finally figured out how to fix the issue.",
        vi: "Cuối cùng tôi cũng tìm ra cách khắc phục sự cố."
      }
    ],
    notes: "Cụm động từ cực kỳ phổ biến trong giao tiếp."
  },
  {
    word: "appreciate",
    meaning: "trân trọng, cảm kích, đánh giá cao",
    phonetic: "/əˈpriː.ʃi.eɪt/",
    pos: "verb",
    deckId: "deck-daily",
    tags: ["daily", "polite"],
    examples: [
      {
        en: "I really appreciate your help with this project.",
        vi: "Tôi thực sự trân trọng sự giúp đỡ của bạn với dự án này."
      }
    ],
    notes: ""
  },
  {
    word: "consistent",
    meaning: "nhất quán, kiên trì, đều đặn",
    phonetic: "/kənˈsɪs.tənt/",
    pos: "adjective",
    deckId: "deck-daily",
    tags: ["habit", "daily"],
    examples: [
      {
        en: "Consistent practice is the secret to fluency.",
        vi: "Luyện tập đều đặn là bí quyết để thành thạo."
      }
    ],
    notes: ""
  },
  {
    word: "mitigate",
    meaning: "giảm nhẹ, làm dịu bớt (rủi ro, tác động)",
    phonetic: "/ˈmɪt.ɪ.ɡeɪt/",
    pos: "verb",
    deckId: "deck-ielts",
    tags: ["ielts", "formal"],
    examples: [
      {
        en: "Early warnings help mitigate the impact of natural disasters.",
        vi: "Cảnh báo sớm giúp giảm nhẹ tác động của thiên tai."
      }
    ],
    notes: ""
  },
  {
    word: "leverage",
    meaning: "tận dụng tối đa, đòn bẩy",
    phonetic: "/ˈlev.ər.ɪdʒ/",
    pos: "verb",
    deckId: "deck-tech",
    tags: ["work", "business"],
    examples: [
      {
        en: "We can leverage automation to save hours every week.",
        vi: "Chúng ta có thể tận dụng tự động hóa để tiết kiệm nhiều giờ mỗi tuần."
      }
    ],
    notes: ""
  }
];
