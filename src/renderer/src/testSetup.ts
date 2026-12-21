HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.open = true;
};

HTMLElement.prototype.checkVisibility = function checkVisibility(this: HTMLElement) {
  return this.isConnected;
};
