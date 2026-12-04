const pool = require('../config/db');

const getAllAuditoriums = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, location, capacity, facilities, image_url, is_active, created_at FROM auditoriums ORDER BY id ASC'
    );
    return res.status(200).json({
      success: true,
      auditoriums: result.rows,
    });
  } catch (error) {
    console.error('getAllAuditoriums error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error listing auditoriums.',
    });
  }
};

const getAuditoriumById = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'SELECT id, name, location, capacity, facilities, image_url, is_active, created_at FROM auditoriums WHERE id = $1',
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Auditorium not found.',
      });
    }
    return res.status(200).json({
      success: true,
      auditorium: result.rows[0],
    });
  } catch (error) {
    console.error('getAuditoriumById error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching auditorium.',
    });
  }
};

const createAuditorium = async (req, res) => {
  try {
    const { name, location, capacity, facilities, image_url } = req.body;

    if (!name || !capacity) {
      return res.status(400).json({
        success: false,
        message: 'Auditorium name and capacity are required.',
      });
    }

    const facilitiesJson = Array.isArray(facilities) ? JSON.stringify(facilities) : JSON.stringify([]);

    const result = await pool.query(
      `INSERT INTO auditoriums (name, location, capacity, facilities, image_url)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [name.trim(), location || '', parseInt(capacity, 10), facilitiesJson, image_url || null]
    );

    return res.status(201).json({
      success: true,
      message: 'Auditorium created successfully.',
      auditorium: result.rows[0],
    });
  } catch (error) {
    if (error.code === '23505') { // Unique constraint violation
      return res.status(400).json({
        success: false,
        message: 'An auditorium with this name already exists.',
      });
    }
    console.error('createAuditorium error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error creating auditorium.',
    });
  }
};

const updateAuditorium = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, location, capacity, facilities, image_url, is_active } = req.body;

    const existing = await pool.query('SELECT * FROM auditoriums WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Auditorium not found.',
      });
    }

    const current = existing.rows[0];

    const updatedName = name ? name.trim() : current.name;
    const updatedLocation = location !== undefined ? location : current.location;
    const updatedCapacity = capacity !== undefined ? parseInt(capacity, 10) : current.capacity;
    const updatedFacilities = facilities !== undefined ? (Array.isArray(facilities) ? JSON.stringify(facilities) : JSON.stringify([])) : JSON.stringify(current.facilities);
    const updatedImageUrl = image_url !== undefined ? image_url : current.image_url;
    const updatedIsActive = is_active !== undefined ? is_active : current.is_active;

    const result = await pool.query(
      `UPDATE auditoriums 
       SET name = $1, location = $2, capacity = $3, facilities = $4, image_url = $5, is_active = $6
       WHERE id = $7
       RETURNING *`,
      [updatedName, updatedLocation, updatedCapacity, updatedFacilities, updatedImageUrl, updatedIsActive, id]
    );

    return res.status(200).json({
      success: true,
      message: 'Auditorium updated successfully.',
      auditorium: result.rows[0],
    });
  } catch (error) {
    console.error('updateAuditorium error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error updating auditorium.',
    });
  }
};

const updateAuditoriumImage = async (req, res) => {
  try {
    const { id } = req.params;

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No image file uploaded. Please choose an image file (JPG, PNG, WEBP, GIF).',
      });
    }

    const existing = await pool.query('SELECT * FROM auditoriums WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Auditorium not found.',
      });
    }

    const imageUrl = `/uploads/${req.file.filename}`;

    const result = await pool.query(
      `UPDATE auditoriums 
       SET image_url = $1
       WHERE id = $2
       RETURNING *`,
      [imageUrl, id]
    );

    return res.status(200).json({
      success: true,
      message: `Auditorium image updated successfully for ${result.rows[0].name}.`,
      auditorium: result.rows[0],
      imageUrl,
    });
  } catch (error) {
    console.error('updateAuditoriumImage error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Internal server error uploading auditorium image.',
    });
  }
};

module.exports = {
  getAllAuditoriums,
  getAuditoriumById,
  createAuditorium,
  updateAuditorium,
  updateAuditoriumImage,
};

