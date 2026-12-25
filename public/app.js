// 0.4 화면을 아직 갖고 있던 기기가 새 주소와 섞였을 때: 옛 화면을 비우고 새 화면을 한 번 다시 연다
if (!sessionStorage.getItem('sg.fresh')) {
  sessionStorage.setItem('sg.fresh', 1);
  caches.delete('saegyeo-v8').finally(() => location.reload());
}
