import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Note, Principle } from '../../core/api/models';
import { NextTimeNoteComponent } from '../../shared/ui/next-time-note/next-time-note.component';
import { NoteRowComponent } from '../../shared/ui/note-row/note-row.component';
import { ReturningNotesComponent } from '../../shared/ui/returning-notes/returning-notes.component';
import { AvatarComponent } from '../../shared/ui/avatar/avatar.component';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { FlowHeaderComponent } from '../../layout/flow-header/flow-header.component';
import { ClearButtonComponent } from '../../shared/ui/clear-button/clear-button.component';
import { ChoiceListComponent } from '../../shared/ui/choice-list/choice-list.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { ExtendChipsComponent } from '../../shared/ui/extend-chips/extend-chips.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { IntensityChipsComponent } from '../../shared/ui/intensity-chips/intensity-chips.component';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PrinciplesDeckComponent } from '../../shared/ui/principles-deck/principles-deck.component';
import { RandomizerComponent } from '../../shared/ui/randomizer/randomizer.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { ChoiceRowComponent } from '../../shared/ui/choice-row/choice-row.component';
import { ReportBarComponent } from '../../shared/ui/report-bar/report-bar.component';
import { StatComponent } from '../../shared/ui/stat/stat.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';
import { TypedTextComponent } from '../../shared/ui/typed-text/typed-text.component';
import { WaveWashComponent } from '../../shared/ui/wave-wash/wave-wash.component';

import { SeaButtonComponent } from '../../shared/ui/sea-button/sea-button.component';
import { SelectFieldComponent } from '../../shared/ui/select-field/select-field.component';
import { AddRowComponent } from '../../shared/ui/add-row/add-row.component';
import { CheckRowComponent } from '../../shared/ui/check-row/check-row.component';
import { EmptyRowComponent } from '../../shared/ui/empty-row/empty-row.component';
import { ItemRowComponent } from '../../shared/ui/item-row/item-row.component';
import { ListRowComponent } from '../../shared/ui/list-row/list-row.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { OpenRowComponent } from '../../shared/ui/open-row/open-row.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SaveRowComponent } from '../../shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { ServiceRowComponent } from '../../shared/ui/service-row/service-row.component';
import { StepRowComponent } from '../../shared/ui/step-row/step-row.component';
import { ToggleComponent } from '../../shared/ui/toggle/toggle.component';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { IconPickerComponent } from '../../shared/ui/icon-picker/icon-picker.component';
import { FixBadgeComponent } from '../../shared/ui/fix-badge/fix-badge.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { ItemChooserComponent } from '../../shared/ui/item-chooser/item-chooser.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { SHAPE_ICONS } from '../shape/shape-icons';

registerIcons({ ...CHOICE_ICONS, ...SHAPE_ICONS, ...ACCOUNT_ICONS, ...NAV_ICONS });

const PRINCIPLES: Principle[] = [
  {
    id: 'urges-pass',
    name: 'Urges pass',
    description: 'Every wave rises, crests and falls.',
    scope: 'global',
  },
  { id: 'kind', name: 'Be kind to yourself', description: null, scope: 'global' },
];

const NOTES: Note[] = [
  {
    id: 'n1',
    swell_id: 'bored',
    swell_name: 'Bored and restless',
    text: 'Water the plants first.',
    source: 'ridden',
    hidden: false,
    created_at: '2026-03-02T12:00:00Z',
  },
  {
    id: 'n2',
    swell_id: 'bored',
    swell_name: 'Bored and restless',
    text: 'Put the kettle on and wait for it.',
    source: 'slip',
    hidden: true,
    created_at: '2026-02-20T12:00:00Z',
  },
];

/**
 * Dev-only gallery of every shared/ui component. gallery.component.spec.ts fails if a component
 * under shared/ui is missing from this template.
 */
@Component({
  selector: 'crest-gallery',
  imports: [
    RouterLink,
    SeaButtonComponent,
    SelectFieldComponent,
    AddRowComponent,
    CheckRowComponent,
    EmptyRowComponent,
    ItemRowComponent,
    ListRowComponent,
    NoticeComponent,
    OpenRowComponent,
    PageHeaderComponent,
    PageTabsComponent,
    RowComponent,
    SaveRowComponent,
    SectionComponent,
    ServiceRowComponent,
    StepRowComponent,
    ToggleComponent,
    PasswordFieldComponent,
    NextTimeNoteComponent,
    NoteRowComponent,
    ReturningNotesComponent,
    CodeBlockComponent,
    IconPickerComponent,
    LockBadgeComponent,
    FixBadgeComponent,
    ItemChooserComponent,
    SwitchComponent,
    AlertComponent,
    AvatarComponent,
    ChoiceListComponent,
    BackLinkComponent,
    BottomBarComponent,
    ButtonComponent,
    EmptyStateComponent,
    ExtendChipsComponent,
    IconComponent,
    IntensityChipsComponent,
    OptionCardComponent,
    PageTitleComponent,
    PrinciplesDeckComponent,
    RandomizerComponent,
    FlowHeaderComponent,
    ClearButtonComponent,
    SheetComponent,
    ChoiceRowComponent,
    ReportBarComponent,
    StatComponent,
    TextFieldComponent,
    ThemeToggleComponent,
    TypedTextComponent,
    WaveWashComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <crest-page-title>Component gallery</crest-page-title>
    <p class="text-muted">Dev only. Toggle the theme to check both.</p>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Sea buttons</h2>
      <button
        crest-sea-button
        type="button"
        sea="swelling"
        heading="There's a wave swelling"
        hint="Rate it, then pick a break"
      ></button>
      <button
        crest-sea-button
        type="button"
        sea="capsizing"
        heading="I'm about to capsize"
        hint="Start a break right now"
      ></button>
      <button
        crest-sea-button
        type="button"
        sea="calm"
        heading="Waters are calm right now"
        hint="Check in and carry on"
      ></button>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Select field, chips cleared from the legend</h2>
      <crest-select-field
        label="What stirred it up? (optional)"
        placeholder="Choose a swell"
        [options]="choices"
        [(value)]="choice"
      />
      <crest-intensity-chips legend="How strong is it now?" clear="legend" [(value)]="intensity" />
    </section>

    <section class="flex flex-col gap-4">
      <h2 class="text-xl">Settings kit</h2>
      <crest-page-tabs [items]="tabs" label="Example" />
      <crest-page-header
        heading="Page header"
        sentence="One sentence about the page."
        [back]="{ to: '/', label: 'Back' }"
      >
        <button actions crest-button icon="plus">Action</button>
      </crest-page-header>
      <crest-notice>Saved.</crest-notice>
      <crest-notice tone="locked">These come from your config files.</crest-notice>
      <crest-notice tone="problem">Something didn't load.</crest-notice>
      <crest-section heading="A section" description="Heading beside one panel of rows.">
        <crest-row label="A switch" hint="Saves at once.">
          <crest-switch bare [checked]="on()" (asked)="on.set($event)" />
        </crest-row>
        <crest-row label="A field" problem="Say what is wrong." [field]="true">
          <crest-text-field bare value="Robin Shore" />
        </crest-row>
        <crest-row label="A button">
          <button crest-button variant="ghost" size="compact">Change</button>
        </crest-row>
        <a crest-open-row routerLink="/" label="An open row" hint="The whole row" icon="waves"></a>
        <crest-list-row
          avatar="Robin Shore"
          title="Robin Shore"
          detail="robin"
          [badges]="[{ text: 'Admin' }]"
          [facts]="['Password', 'Last here today']"
          openLabel="Edit Robin Shore"
        />
        <crest-service-row
          name="Example ID"
          icon="nav-oidc"
          detail="1 person signs in with it"
          switchLabel="Show on the sign-in page"
          [checked]="on()"
          (toggled)="on.set($event)"
        >
          <button crest-button variant="secondary" size="compact">Check it</button>
          <button crest-button variant="ghost" size="compact">Edit</button>
        </crest-service-row>
        <crest-item-row
          title="Take a short walk"
          icon="footprints"
          [movable]="true"
          [removable]="true"
        />
        <button crest-add-row type="button">Add a break</button>
        <crest-empty-row text="Nothing connected yet." />
        <crest-step-row [number]="1" heading="A step">What to do.</crest-step-row>
        <crest-check-row [ok]="false" label="This browser is subscribed" fix="Switch it on." />
        <crest-save-row [dirty]="true" />
      </crest-section>
      <crest-toggle legend="Pick or make" [choices]="toggleChoices" [(value)]="toggled" />
    </section>

    <section class="flex flex-col gap-4">
      <h2 class="text-xl">Editor pieces</h2>
      <crest-switch
        label="Ask for a 1-10 rating"
        hint="At the start and the end"
        [(checked)]="on"
      />
      <crest-lock-badge />
      <crest-lock-badge text="Built into crest" />
      <crest-fix-badge />
      <crest-icon-picker [icons]="pickable" [(value)]="icon" />
      <crest-item-chooser
        [groups]="chooserGroups"
        [disabled]="['walk']"
        query=""
        (choose)="picked.set($event)"
      />
      <crest-code-block text="id: stretch&#10;name: Stretch it out" label="Example" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Button, icon, theme toggle</h2>
      <div class="flex flex-wrap items-center gap-3">
        <button crest-button>Primary</button>
        <button crest-button variant="secondary" icon="shuffle">Secondary</button>
        <button crest-button variant="ghost">Ghost</button>
        <button crest-button variant="slip" icon="life-buoy">I slipped</button>
        <button crest-button disabled>Disabled</button>
        <crest-icon name="waves" label="Waves" />
        <crest-icon name="unknown-name" />
        <crest-theme-toggle />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Menu icons, avatar, menu rows</h2>
      <div class="flex flex-wrap items-center gap-3">
        @for (name of navIcons; track name) {
          <crest-icon [name]="name" [label]="name" />
        }
        <crest-avatar name="Robin Shore" />
        <crest-avatar name="Robin" />
      </div>
      <div class="flex w-54 flex-col gap-1">
        <span class="menu-row"><crest-icon name="nav-home" />Resting</span>
        <span class="menu-row menu-active"><crest-icon name="nav-reports" />Current</span>
        <span class="menu-row menu-sub">Sub-page</span>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Option card (tide rows), back link</h2>
      <crest-back-link to="/" label="Back home" />
      <div class="tide-list">
        <button
          crest-option-card
          heading="Bored and restless"
          detail="Nothing to do, and the urge fills the gap."
          icon="hourglass"
        ></button>
        <button
          crest-option-card
          heading="Take a short walk"
          detail="Step outside for a few minutes."
          icon="footprints"
          tag="Tried this wave"
        ></button>
        <button
          crest-option-card
          heading="Lit: where the randomizer is"
          detail="A filled row with a crest bar on its edge."
          icon="waves"
          [lit]="true"
        ></button>
        <button
          crest-option-card
          heading="Compact, so a long list fits"
          detail="The detail stays on one line, however long it runs on and on and on."
          icon="cloud"
          [compact]="true"
        ></button>
        <button
          crest-option-card
          heading="Disabled"
          detail="No fill, dimmed."
          icon="lock"
          disabled
        ></button>
        <button
          crest-option-card
          heading="A very long title that has to wrap onto several lines instead of being cut off at the edge"
        ></button>
      </div>
      <h2 class="text-xl">Sandbar</h2>
      <div class="sandbar flex flex-col gap-1 px-4 pt-6 pb-4">
        <p class="font-serif text-lg">Urges pass</p>
        <p>Sand with a wave-cut top edge, for things to keep in mind.</p>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Flow header, stat, empty state, alert</h2>
      <crest-flow-header />
      <crest-alert message="That step already happened. Let's pick up from here." />
      <crest-report-bar label="Last four weeks" value="5.2 out of 10" [fill]="0.52" />
      <crest-report-bar
        label="The four weeks before"
        value="6.8 out of 10"
        [fill]="0.68"
        tone="quiet"
      />
      <fieldset class="rounded-2xl border border-line">
        <legend class="sr-only">A choice</legend>
        <crest-choice-row
          name="gallery-choice"
          value="a"
          label="Take a short walk"
          hint="Eases about 2 points"
          [checked]="true"
        />
        <crest-choice-row name="gallery-choice" value="b" label="Decide when it comes" />
      </fieldset>
      <crest-stat [value]="12" label="waves ridden" />
      <crest-stat [value]="3" label="this week" tone="plain" />
      <crest-empty-state />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Extend chips</h2>
      <crest-extend-chips (picked)="extended.set($event)" />
      <p class="text-muted">Added: {{ extended() ?? 'nothing' }} minutes</p>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Intensity chips, text field</h2>
      <crest-intensity-chips [(value)]="intensity" />
      <p class="text-sm text-muted">
        Clear sits right under the scale; pages with a bottom bar place it themselves.
      </p>
      <p class="text-muted">Chosen: {{ intensity() ?? 'nothing' }}</p>
      <crest-choice-list
        legend="What stirred it up? (optional)"
        [options]="choices"
        [(value)]="choice"
      />
      <crest-text-field label="Name" hint="What you call them." [(value)]="note" />
      <crest-password-field
        label="Password"
        hint="At least 8 characters."
        autocomplete="new-password"
        [(value)]="secret"
      />
    </section>

    <section class="flex flex-col gap-4">
      <h2 class="text-xl">Next-time notes</h2>
      <crest-next-time-note hint="Optional. What helped, or what to try." [swellKnown]="true" />
      <crest-next-time-note
        hint="Optional. What helped, or what to try."
        [askSwell]="true"
        [options]="choices"
      />
      <crest-returning-notes [notes]="notes" />
      <div class="divide-y divide-line rounded-2xl border border-line bg-surface">
        @for (n of notes; track n.id) {
          <crest-note-row [note]="n" />
        }
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Typed text, randomizer</h2>
      <p class="font-serif text-2xl"><crest-typed-text text="Settle in for a moment." /></p>
      <crest-randomizer [items]="items" [(active)]="lit" />
      <div class="tide-list">
        @for (i of items; track i.id) {
          <button
            crest-option-card
            [heading]="i.title"
            icon="circle"
            [compact]="true"
            [lit]="lit() === i.id"
          ></button>
        }
      </div>
      <crest-clear-button [active]="true" label="Clear (shown on its own)" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Sheet, principles deck</h2>
      <button crest-button variant="secondary" (click)="why.open()">Remember why</button>
      <crest-sheet heading="Remember why" #why>
        <crest-principles-deck [principles]="principles" />
      </crest-sheet>
      <button crest-button variant="secondary" (click)="menu.open()">A sheet with a handle</button>
      <crest-sheet heading="More" [handle]="true" #menu>
        <span class="menu-row">A row in the sheet</span>
      </crest-sheet>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl">Wave wash</h2>
      <div class="relative h-40 overflow-hidden rounded-2xl bg-sand p-4 text-on-sand">
        <p>A wave washes over this box, then the app moves on.</p>
        <crest-wave-wash [play]="washing()" (done)="washDone.set(true)" />
      </div>
      <button crest-button variant="secondary" (click)="replayWash()">Replay</button>
      @if (washDone()) {
        <p class="text-sm text-muted">Done.</p>
      }
      <a routerLink="/dev/games" class="underline underline-offset-4">Open the game lab</a>
    </section>

    <crest-bottom-bar>
      <button crest-button [full]="true">Bottom bar action</button>
    </crest-bottom-bar>
  `,
})
export class GalleryComponent {
  protected readonly tabs = [
    { path: '/dev/gallery', label: 'Gallery' },
    { path: '/dev/games', label: 'Games' },
  ];
  protected readonly toggleChoices = [
    { id: 'pick', label: 'Pick one you have' },
    { id: 'make', label: 'Make a new one' },
  ];
  protected readonly toggled = signal('pick');
  protected readonly navIcons = Object.keys(NAV_ICONS);
  protected readonly washing = signal(false);
  protected readonly washDone = signal(false);
  protected replayWash(): void {
    this.washDone.set(false);
    this.washing.set(false);
    queueMicrotask(() => this.washing.set(true));
  }
  protected readonly on = signal(true);
  protected readonly icon = signal('cloud');
  protected readonly pickable = Object.keys(CHOICE_ICONS).slice(0, 8);
  protected readonly picked = signal('');
  protected readonly chooserGroups = [
    {
      label: 'Yours',
      items: [{ id: 'walk', name: 'Short walk', description: 'Around the block' }],
    },
    { label: 'Built into crest', items: [{ id: 'water', name: 'Cold water', icon: 'waves' }] },
  ];
  protected readonly lit = signal<string | null>(null);
  protected readonly intensity = signal<number | null>(null);
  protected readonly extended = signal<number | null>(null);
  protected readonly note = signal('');
  protected readonly secret = signal('');
  protected readonly choice = signal<string | null>(null);
  protected readonly choices = [
    { id: 'bored', label: 'Bored and restless' },
    { id: 'late', label: 'Late and cannot switch off' },
  ];
  protected readonly principles = PRINCIPLES;
  protected readonly notes = NOTES;
  protected readonly items = [
    { id: 'walk', title: 'Take a short walk' },
    { id: 'water', title: 'Drink cold water' },
    { id: 'call', title: 'Call a friend' },
  ];
}
