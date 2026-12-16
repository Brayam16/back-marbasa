function status(req, res) {
  res.json({ status: 'ok', message: 'API de VALTOR disponible', uptime: process.uptime() });
}

function echo(req, res) {
  res.json({ received: req.body });
}

module.exports = {
  status,
  echo
};
