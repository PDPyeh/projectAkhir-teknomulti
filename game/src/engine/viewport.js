// Ukuran layar dalam piksel CSS. Dibaca sekali tiap berubah: membaca innerWidth di tengah gambar memaksa browser menghitung tata letak dulu.
export const viewport = { width: innerWidth, height: innerHeight };
addEventListener("resize", () => Object.assign(viewport, { width: innerWidth, height: innerHeight }));
