function exigirLogin(...papeis) {
  return (req, res, next) => {
    const user = req.session.usuario;
    if (!user) return res.status(401).json({ erro: 'Faça login para continuar.' });
    if (papeis.length && !papeis.includes(user.papel)) {
      return res.status(403).json({ erro: 'Você não tem permissão para isso.' });
    }
    next();
  };
}

module.exports = { exigirLogin };
