// The mark follows the theme. src/app/icon.svg is the same drawing without the frame, which is lost at tab size.
export const Logo = () => (
  <span className="flex items-center gap-2 font-semibold tracking-tight">
    <svg viewBox="92 92 944 944" className="size-7 shrink-0" aria-hidden="true">
      <rect x="123" y="123" width="882" height="882" rx="122" fill="none" strokeWidth="62" className="stroke-primary" />
      <path className="fill-primary" d="M468 296H450C340 296 262 362 262 458C262 560 330 604 468 634V536C400 524 364 496 364 456C364 410 402 384 468 384ZM505 298H611V512C640 470 682 446 738 446C820 446 876 506 876 600V876H774V604C774 556 744 530 696 530C646 530 616 562 611 610C602 670 560 735 505 750ZM250 692H354C362 754 408 796 480 796C570 796 620 700 648 618C672 640 686 672 686 714C686 816 600 886 480 886C346 886 256 808 250 692Z" />
      <circle cx="805" cy="321" r="73" className="fill-chart-2" />
    </svg>
    SoloHire
  </span>
);
