const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadsDir = path.join(__dirname, '../../uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Memory storage for event posters - does NOT store files in backend folder
const posterMemoryStorage = multer.memoryStorage();

const posterFileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png/;
  const extName = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimeType = allowedTypes.test(file.mimetype.toLowerCase());

  if (extName && mimeType) {
    return cb(null, true);
  } else {
    return cb(new Error('Only JPG, JPEG, and PNG images are allowed for posters!'));
  }
};

const uploadPoster = multer({
  storage: posterMemoryStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: posterFileFilter,
});

const auditoriumStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    const audId = req.params?.id ? `aud-${req.params.id}` : 'auditorium';
    cb(null, `${audId}-${uniqueSuffix}${ext}`);
  },
});

const imageOnlyFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp/;
  const extName = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimeType = allowedTypes.test(file.mimetype);

  if (extName && mimeType) {
    return cb(null, true);
  } else {
    cb(new Error('Only image files (jpg, jpeg, png, gif, webp) are allowed for auditoriums!'));
  }
};

const uploadAuditoriumImage = multer({
  storage: auditoriumStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: imageOnlyFilter,
});

module.exports = { uploadPoster, uploadAuditoriumImage };

