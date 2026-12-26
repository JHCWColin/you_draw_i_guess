for (let i = 0; i < 65; i++) {
  const star = document.createElement('i');
  star.style.left = Math.random() * 100 + '%';
  star.style.top = Math.random() * 100 + '%';
  star.style.animationDelay = -Math.random() * 4 + 's';
  document.querySelector('#stars').append(star);
}
// Distribute the falling paper along the sides, keeping the centre clear.
for (let i = 0; i < 18; i++) {
  const ribbon = document.createElement('i');
  const duration = 8 + Math.random() * 7;
  ribbon.style.left = (i % 2 ? 79 : 1) + Math.random() * 19 + '%';
  ribbon.style.animationDuration = duration + 's';
  ribbon.style.animationDelay = -Math.random() * duration + 's';
  document.querySelector('#ribbons').append(ribbon);
}
