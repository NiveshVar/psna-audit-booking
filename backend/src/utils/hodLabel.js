const DEPARTMENT_CODE_MAP = {
  'computer science & engineering': 'CSE',
  'computer science and engineering': 'CSE',
  'cse': 'CSE',
  'electronics & communication': 'ECE',
  'electronics and communication': 'ECE',
  'electronics & communication engineering': 'ECE',
  'ece': 'ECE',
  'mechanical engineering': 'MECH',
  'mech': 'MECH',
  'information technology': 'IT',
  'it': 'IT',
  'electrical engineering': 'EEE',
  'electrical & electronics engineering': 'EEE',
  'eee': 'EEE',
  'civil engineering': 'CIVIL',
  'civil': 'CIVIL',
  'artificial intelligence & data science': 'AI&DS',
  'artificial intelligence and data science': 'AI&DS',
  'ai&ds': 'AI&DS',
  'aids': 'AI&DS',
  'computer science & business systems': 'CSBS',
  'computer science and business systems': 'CSBS',
  'csbs': 'CSBS',
  'biomedical engineering': 'BME',
  'bme': 'BME',
  'chemical engineering': 'CHEM',
  'chem': 'CHEM',
  'biotechnology': 'BT',
  'bt': 'BT',
  'science & humanities': 'S&H',
  'science and humanities': 'S&H',
  's&h': 'S&H',
};

function resolveDepartmentShortCode(department) {
  const raw = String(department || '').trim();
  if (!raw) return '';
  const stripped = raw.replace(/^department\s+of\s+/i, '').trim();
  const mapped = DEPARTMENT_CODE_MAP[stripped.toLowerCase()];
  return mapped || stripped;
}

function formatDepartmentHodLabel(department) {
  const shortCode = resolveDepartmentShortCode(department);
  if (!shortCode) return 'Department HOD';
  return `Department of ${shortCode}`;
}

module.exports = {
  resolveDepartmentShortCode,
  formatDepartmentHodLabel,
};
