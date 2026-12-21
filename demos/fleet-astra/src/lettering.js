const letters = {
  W: [55, "M0 0h12l3 32 9-25h9l3 25L46 0h11L40 48H28l-4-23-8 23H5z"],
  A: [43, "M0 48 19 0h14l9 48H30l-1.4-9H15l-3 9zm18-19h9l-2.3-16z"],
  K: [42, "M2 0h11v21L30 0h14L24 23l17 25H27L14 28l-2 2v18H1z"],
  E: [35, "M1 0h35v10H13v9h19v9H13v10h23v10H1z"],
  M: [52, "M1 0h14l12 27L39 0h13v48H41V19L31 42h-9L12 19v29H1z"],
  R: [
    41,
    "M1 0h29l9 8v16l-9 7 12 17H28L18 32h-5v16H1zm12 10v12h11l4-3v-6l-3-3z",
  ],
  I: [14, "M1 0h12v48H1z"],
  D: [42, "M1 0h25l14 13v22L27 48H1zm12 10v28h10l6-7V17l-7-7z"],
  N: [44, "M1 0h12l19 28V0h11v48H31L13 21v27H1z"],
};
function line(word, y) {
  let x = 0;
  let shapes = "";
  for (const ch of word) {
    const [w, p] = letters[ch];
    shapes += '<path transform="translate(' + x + ' 0)" d="' + p + '"/>';
    x += w + 3;
  }
  return '<g transform="translate(9 ' + y + ') skewX(-9)">' + shapes + "</g>";
}
export const titleType =
  '<svg class="title-type" viewBox="0 0 333 103" fill="currentColor" fill-rule="evenodd" aria-hidden="true">' +
  line("WAKE", 0) +
  line("MERIDIAN", 54) +
  "</svg>";
