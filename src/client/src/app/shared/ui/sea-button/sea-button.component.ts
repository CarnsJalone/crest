import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type Sea = 'swelling' | 'capsizing' | 'calm';

/** The boat (48 x 46), shared by all three. */
const BOAT = [
  'M2 31 L46 31 C43 39 38 43 31 43 L16 43 C9 43 4 38 2 31 Z',
  'M23 2 L23 27 L7 27 Z M26 8 L26 27 L39 27 Z',
];

const SEAS: Record<Sea, { box: string; title: string; hint: string }> = {
  swelling: {
    box: 'min-h-[148px] bg-primary-soft text-on-primary-soft',
    title: 'text-[1.375rem] leading-[1.8125rem]',
    hint: '',
  },
  capsizing: {
    box: 'min-h-[192px] bg-coral text-on-coral',
    title: 'text-[1.625rem] leading-[2.125rem]',
    hint: '',
  },
  // The calm border is drawn over the water: a real one would shift everything by 1 px.
  calm: {
    box: "min-h-[100px] bg-surface text-ink after:pointer-events-none after:absolute after:inset-0 after:rounded-[20px] after:border after:border-line after:content-['']",
    title: 'text-[1.25rem] leading-[1.625rem]',
    hint: 'text-muted',
  },
};

/**
 * One of Home's three ways in: a title and a hint over a drawing of the water. The rougher the
 * water, the more urgent. The art is decoration; the name is the title and the hint.
 */
@Component({
  selector: 'button[crest-sea-button]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()' },
  template: `<span class="relative z-10 block pt-[18px] pr-3 pl-5">
      <span class="block font-serif font-semibold" [class]="look().title">{{ heading() }}</span>&ngsp;
      <span class="mt-0.5 block text-[1rem]" [class]="look().hint">{{ hint() }}</span>
    </span>
    @switch (sea()) {
      @case ('swelling') {
        <svg
          aria-hidden="true"
          class="absolute inset-0 size-full text-primary"
          viewBox="0 0 361 148"
          preserveAspectRatio="none"
          fill="currentColor"
        >
          <path
            opacity=".24"
            d="M0 124 C50 126 90 124 130 114 C175 102 205 88 248 88 C295 88 325 106 361 116 L361 148 L0 148 Z"
          />
        </svg>
        <svg
          aria-hidden="true"
          class="absolute bottom-4 left-[34px] -rotate-5 text-on-primary-soft"
          viewBox="0 0 48 46"
          width="48"
          height="46"
          fill="currentColor"
        >
          @for (d of boat; track d) {
            <svg:path [attr.d]="d" />
          }
        </svg>
        <svg
          aria-hidden="true"
          class="absolute inset-0 size-full text-primary"
          viewBox="0 0 361 148"
          preserveAspectRatio="none"
          fill="currentColor"
        >
          <path
            opacity=".36"
            d="M0 128 C50 124 95 132 145 128 C195 122 225 112 262 113 C300 114 330 126 361 130 L361 148 L0 148 Z"
          />
        </svg>
      }
      @case ('calm') {
        <svg
          aria-hidden="true"
          class="absolute inset-0 size-full text-primary"
          viewBox="0 0 361 100"
          preserveAspectRatio="none"
          fill="currentColor"
        >
          <path
            opacity=".2"
            d="M0 84 C14 76 30 75 46 83 C62 90 78 78 94 78 C112 78 122 88 140 87 C156 86 166 81 180 82 C198 83 208 88 226 88 L361 88 L361 100 L0 100 Z"
          />
        </svg>
        <svg
          aria-hidden="true"
          class="absolute right-[15px] bottom-[9px] text-on-primary-soft"
          viewBox="0 0 48 46"
          width="48"
          height="46"
          fill="currentColor"
        >
          @for (d of boat; track d) {
            <svg:path [attr.d]="d" />
          }
        </svg>
        <svg
          aria-hidden="true"
          class="absolute inset-0 size-full text-primary"
          viewBox="0 0 361 100"
          preserveAspectRatio="none"
          fill="currentColor"
        >
          <path opacity=".26" d="M0 91 C60 88 120 92 200 90 L361 89 L361 100 L0 100 Z" />
        </svg>
      }
      @case ('capsizing') {
        <svg
          aria-hidden="true"
          class="absolute right-0 bottom-0 h-auto w-full max-w-[361px] overflow-visible text-on-coral"
          viewBox="0 0 361 192"
          fill="currentColor"
        >
          <g transform="translate(15 11)">
            <path
              opacity=".3"
              d="M-300 171 C-200 175 -110 168 -20 170 C40 166 100 173 150 171 C208 169 252 160 272 132 C284 113 281 90 260 85 C246 82 236 91 233 107 C218 84 236 56 270 40 C298 27 332 21 361 27 L361 192 L-300 192 Z"
            />
            <g
              opacity=".38"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
            >
              <path d="M232 170 C270 160 296 136 296 106 C296 88 288 74 274 68" />
              <path d="M262 176 C300 162 320 136 320 104 C320 82 310 64 296 56" />
              <path d="M298 180 C330 164 344 138 344 104 C344 80 336 60 324 48" />
            </g>
            <path
              opacity=".92"
              d="M361 27 C332 21 298 27 270 40 C236 56 218 84 233 107 C228 113 229 120 235 121 C241 121 243 115 241 110 C246 113 252 109 250 103 C249 100 247 98 246 97 C250 100 257 98 257 92 C257 88 254 86 252 84 C257 87 265 84 264 77 C263 73 260 71 258 70 C265 72 273 68 272 61 C279 64 287 59 286 52 C294 56 302 51 302 45 C311 49 319 45 320 40 C330 44 341 41 344 37 C350 39 356 39 361 38 Z"
            />
            <g opacity=".85">
              <circle cx="219" cy="104" r="2.6" />
              <circle cx="212" cy="92" r="1.8" />
              <circle cx="222" cy="122" r="2" />
              <circle cx="247" cy="125" r="2.2" />
              <circle cx="209" cy="112" r="1.5" />
              <circle cx="226" cy="68" r="1.8" />
            </g>
          </g>
          <g transform="translate(196 127) rotate(-20 24 23)">
            @for (d of boat; track d) {
              <svg:path [attr.d]="d" />
            }
          </g>
          <path
            opacity=".34"
            d="M-280 178 C-240 172 -200 182 -160 178 C-110 173 -60 190 0 180 C40 172 80 180 120 178 C160 176 190 168 222 171 C262 175 310 184 361 176 L361 192 L-280 192 Z"
          />
        </svg>
      }
    }`,
})
export class SeaButtonComponent {
  readonly sea = input.required<Sea>();
  readonly heading = input.required<string>();
  readonly hint = input.required<string>();

  protected readonly boat = BOAT;
  protected readonly look = computed(() => SEAS[this.sea()]);
  protected readonly classes = computed(
    () =>
      'tap relative flex w-full flex-col overflow-hidden rounded-[20px] text-left select-none disabled:opacity-60 ' +
      this.look().box,
  );
}
