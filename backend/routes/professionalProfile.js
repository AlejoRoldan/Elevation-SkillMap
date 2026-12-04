const router = require('express').Router();
const profile = require('../utils/professionalProfile');

function handle(work) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.user.role !== 'user') return res.status(403).json({ code: 'profile_forbidden' });
    try {
      res.json(await work(req.user.id, req.body));
    } catch (error) {
      if (error instanceof profile.ProfileError) return res.status(error.status).json({ code: error.code, error: error.message });
      console.error('Error en el perfil profesional:', error?.name);
      res.status(503).json({ code: 'profile_unavailable' });
    }
  };
}

router.get('/', handle(profile.read));
router.put('/', handle(profile.save));

module.exports = router;
