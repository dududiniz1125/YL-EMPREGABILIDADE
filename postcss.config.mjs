// Tailwind CSS v4 + compatibilidade com navegadores antigos.
// @csstools/postcss-cascade-layers converte os @layer (Safari < 15.4, Chrome < 99
// ignoram o bloco inteiro) em seletores equivalentes, para o site não ficar sem estilo.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    "@csstools/postcss-cascade-layers": {},
  },
}

export default config
