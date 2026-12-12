// Single source of truth for every fact shown in the portfolio.
// Only information supplied by Saran V is included here.

export const PROFILE = {
  name: 'SARAN V',
  title: 'Junior Full Stack Developer',
  role: 'Aspiring Full Stack Developer',
  github: 'https://github.com/Sarancode6369',
  githubUser: 'Sarancode6369',
  linkedin: 'https://www.linkedin.com/in/saran-v-65bb31300',
  portfolio: 'https://saran-portfolio1-d88i5.vercel.app/'
};

// The "Contact Me" button opens this destination. It is a real, configured
// link (LinkedIn profile). Change it here if you prefer another channel.
export const CONTACT_DESTINATION = PROFILE.linkedin;

export const EDUCATION = {
  college: 'J.J. College of Engineering and Technology, Trichy.'
};

// Skill planets. `pos` = orbit radius / height / start angle (radians).
export const SKILL_PLANETS = [
  {
    id: 'frontend', name: 'Frontend Planet', short: 'Frontend', type: 'ocean',
    colors: ['#1d4ed8', '#38bdf8', '#e0f2fe'], atmosphere: '#5ab0ff', size: 3.2,
    orbit: 62, height: 8, angle: 0.2, speed: 0.012,
    items: ['React.js', 'JavaScript', 'HTML5', 'CSS3']
  },
  {
    id: 'backend', name: 'Backend Planet', short: 'Backend', type: 'rocky',
    colors: ['#3b1d6e', '#7c3aed', '#c4b5fd'], atmosphere: '#a78bfa', size: 3.6,
    orbit: 74, height: -6, angle: 1.15, speed: 0.010,
    items: ['Java', 'Spring Boot', 'Node.js', 'Python', 'Flask', 'REST APIs']
  },
  {
    id: 'database', name: 'Database Planet', short: 'Database', type: 'ice',
    colors: ['#0e7490', '#67e8f9', '#ecfeff'], atmosphere: '#67e8f9', size: 2.8,
    orbit: 58, height: -10, angle: 2.05, speed: 0.013,
    items: ['MySQL', 'SQL']
  },
  {
    id: 'ai', name: 'AI Integration Planet', short: 'AI', type: 'gas',
    colors: ['#a21caf', '#e879f9', '#fdf4ff'], atmosphere: '#f0abfc', size: 4.0,
    orbit: 80, height: 10, angle: 2.95, speed: 0.009,
    items: ['LLM APIs', 'Groq API', 'Prompt Engineering']
  },
  {
    id: 'blockchain', name: 'Blockchain Planet', short: 'Blockchain', type: 'crystal',
    colors: ['#312e81', '#6366f1', '#a5b4fc'], atmosphere: '#818cf8', size: 3.0,
    orbit: 66, height: 4, angle: 3.85, speed: 0.011,
    items: ['Blockchain', 'IPFS', 'ECC']
  },
  {
    id: 'cloud', name: 'Cloud Planet', short: 'Cloud', type: 'cloud',
    colors: ['#0369a1', '#7dd3fc', '#ffffff'], atmosphere: '#bae6fd', size: 3.4,
    orbit: 86, height: -12, angle: 4.7, speed: 0.008,
    items: ['AWS', 'Vercel']
  },
  {
    id: 'cs', name: 'Computer Science Planet', short: 'CS', type: 'rocky',
    colors: ['#4c1d95', '#8b5cf6', '#ddd6fe'], atmosphere: '#c4b5fd', size: 3.8,
    orbit: 70, height: 12, angle: 5.5, speed: 0.0095,
    items: ['OOP', 'Data Structures and Algorithms', 'Collections', 'Exception Handling', 'Problem Solving']
  },
  {
    id: 'tools', name: 'Developer Tools Planet', short: 'Dev Tools', type: 'ocean',
    colors: ['#1e3a8a', '#3b82f6', '#bfdbfe'], atmosphere: '#93c5fd', size: 2.6,
    orbit: 54, height: 9, angle: 6.0, speed: 0.014,
    items: ['Git', 'GitHub']
  }
];

// Soft skills are a space-station module (not a planet).
export const SOFT_SKILLS = ['Time Management', 'Teamwork', 'Communication', 'Creativity'];

export const PROJECT_PLANETS = [
  {
    id: 'nestora', mission: 'Mission 01', name: 'NESTORA',
    subtitle: 'Smart Township Management System',
    description:
      'A smart township management system built to manage apartment maintenance, billing, resident complaints and visitor entry, with AI-powered complaint assistance.',
    tech: ['JavaScript', 'Node.js', 'MySQL 8', 'HTML', 'CSS', 'Groq API'],
    github: null, demo: null,
    type: 'lava', colors: ['#7c2d12', '#f97316', '#fde68a'], atmosphere: '#fb923c', size: 4.6,
    orbit: 112, height: 6, angle: 0.7, speed: 0.006
  },
  {
    id: 'civicpath', mission: 'Mission 02', name: 'CIVICPATH',
    subtitle: 'Government Welfare Scheme Chatbot',
    description:
      'A chatbot developed to help users easily find information about government welfare schemes and their eligibility.',
    tech: ['Python', 'Flask', 'HTML', 'CSS', 'JavaScript'],
    github: 'https://github.com/Sarancode6369/Civicpath-government-scheme-chatbot',
    demo: 'https://civicpath-government-scheme-chatbot.vercel.app/',
    type: 'ocean', colors: ['#064e3b', '#10b981', '#d1fae5'], atmosphere: '#6ee7b7', size: 4.8,
    orbit: 126, height: -8, angle: 2.8, speed: 0.005
  },
  {
    id: 'blockstore', mission: 'Mission 03', name: 'BLOCKCHAIN CLOUD STORAGE',
    subtitle: 'Blockchain-Based Decentralized Cloud Storage with Privacy-Preserving Access Control',
    description:
      'A decentralized cloud storage system using IPFS and blockchain, with ECC-based encryption to securely store files and control user access.',
    tech: ['Blockchain', 'IPFS', 'ECC'],
    github: null, demo: null,
    type: 'crystal', colors: ['#1e1b4b', '#7c3aed', '#f0abfc'], atmosphere: '#c084fc', size: 4.4,
    orbit: 118, height: 12, angle: 4.9, speed: 0.0055
  }
];

export const INTERNSHIP = {
  company: 'Igenuine Soft Solution',
  role: 'Java Development Intern',
  duration: '01-07-2025 to 30-07-2025',
  status: 'MISSION COMPLETE',
  timeline: [
    { label: '01-07-2025', text: 'Mission start: joined as Java Development Intern.' },
    {
      label: 'Hands-on tasks',
      text: 'Worked with Core Java and OOP concepts through hands-on tasks.'
    },
    {
      label: 'Internship project',
      text: 'Built an Employee Payroll Management System as an internship project.'
    },
    { label: '30-07-2025', text: 'Mission complete.' }
  ]
};

// Only the titles were supplied; no IDs, issuers or extra claims are invented.
export const CERTIFICATES = [
  { id: 'dotnet', title: 'Dot Net Full Stack Certificate' },
  { id: 'fullstack', title: 'Full Stack Development' },
  { id: 'bigdata', title: 'Introduction to Bigdata' }
];

export const INTERESTS = ['Coding', 'Web Development', 'UI/UX Design', 'Logical Reasoning'];
export const HOBBIES = ['Cricket', 'Chess', 'E-Games'];
export const LANGUAGES = ['English', 'Tamil', 'Telugu'];
