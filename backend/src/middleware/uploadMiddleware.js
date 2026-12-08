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

// Booking submission files: optional event poster (image) + signed permission letter (image or PDF).
// Both are kept in memory and stored in PostgreSQL, never on disk.
const BOOKING_FILE_RULES = {
  poster: { ext: /^\.(jpe?g|png)$/, mime: /^image\/(jpeg|png)$/, message: 'Poster must be a JPG or PNG image.' },
  letter: { ext: /^\.(jpe?g|png|pdf)$/, mime: /^(image\/(jpeg|png)|application\/pdf)$/, message: 'Letter must be a PDF, JPG or PNG file.' },
};

const uploadBookingFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    const rule = BOOKING_FILE_RULES[file.fieldname];
    if (!rule) return cb(new Error(`Unexpected file field: ${file.fieldname}`));
    const extOk = rule.ext.test(path.extname(file.originalname || '').toLowerCase());
    const mimeOk = rule.mime.test(String(file.mimetype || '').toLowerCase());
    if (extOk && mimeOk) return cb(null, true);
    return cb(new Error(rule.message));
  },
}).fields([
  { name: 'poster', maxCount: 1 },
  { name: 'letter', maxCount: 1 },
]);

// Wrap multer so upload errors come back as a clean 400 instead of the global 500 handler
const handleBookingUploads = (req, res, next) => {
  uploadBookingFiles(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 5 MB or smaller.' : err.message;
    return res.status(400).json({ success: false, message });
  });
};

module.exports = { uploadPoster, uploadAuditoriumImage, handleBookingUploads };

