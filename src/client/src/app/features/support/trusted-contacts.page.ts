import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { DeploymentService, type DeploymentContext } from '../../core/platform/deployment';
import { deviceName } from '../../core/platform/device';
import { NAVIGATOR } from '../../core/platform/navigator';
import { smsSupport } from '../../core/platform/sms';
import { useWideFooter } from '../../layout/footer-wide';
import { SUPPORT_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { AddRowComponent } from '../../shared/ui/add-row/add-row.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { EmptyRowComponent } from '../../shared/ui/empty-row/empty-row.component';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { KIT_ICONS } from '../../shared/ui/icon/kit-icons';
import { ListRowComponent } from '../../shared/ui/list-row/list-row.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { RowControlDirective } from '../../shared/ui/row/row-control.directive';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SaveRowComponent } from '../../shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { ContactSheetComponent } from './contact-sheet.component';
import { TrustedContactsStore } from './trusted-contacts.store';

registerIcons({ smartphone: CHOICE_ICONS['smartphone']! });

const DEVICE_WORDS = {
  yes: (app: string) =>
    `Tapping a contact opens ${app} with their number. Nothing is sent until you press Send.`,
  maybe: () =>
    "Tapping a contact may open Messages. If it doesn't, copy the number and your message.",
  unlikely: () =>
    'This computer may not have a texting app. crest shows the number and your message so you ' +
    'can copy them to your phone.',
};

/** Support › Trusted Contacts: who to text when a wave is big. */
@Component({
  selector: 'crest-trusted-contacts-page',
  imports: [
    AddRowComponent,
    ButtonComponent,
    ContactSheetComponent,
    EmptyRowComponent,
    ListRowComponent,
    NoticeComponent,
    PageHeaderComponent,
    PageTabsComponent,
    RowComponent,
    RowControlDirective,
    SaveRowComponent,
    SectionComponent,
    SwitchComponent,
  ],
  providers: [TrustedContactsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Support" [always]="true" />
    <crest-page-header
      heading="Trusted Contacts"
      sentence="People you can text when a wave is big."
      [back]="{ to: '/support', label: 'Support' }"
      [inTabs]="true"
    />
    @if (store.error(); as e) {
      <crest-notice tone="problem">{{ e }}</crest-notice>
    }
    @if (store.support(); as s) {
      <crest-section
        heading="Reach out"
        description="A break that opens a text to someone you chose."
      >
        <crest-row
          label="Offer it as a break"
          hint="Offered in your breaks once you have a contact."
        >
          <crest-switch
            bare
            [checked]="s.reach_out_enabled"
            (asked)="store.update({ reach_out_enabled: $event })"
          />
        </crest-row>
      </crest-section>

      <crest-section heading="Your contacts" description="Only you can see these.">
        @if (!s.contacts.length) {
          <crest-empty-row text="Nobody here yet. Add someone you'd text when a wave is big.">
            <button
              crest-button
              type="button"
              variant="secondary"
              size="compact"
              icon="plus"
              (click)="sheet().open()"
            >
              Add a contact
            </button>
          </crest-empty-row>
        }
        @for (c of s.contacts; track c.id) {
          <crest-list-row icon="smartphone" [title]="c.name" [detail]="c.phone">
            <button
              crest-button
              type="button"
              variant="ghost"
              size="compact"
              [attr.aria-label]="'Edit ' + c.name"
              (click)="sheet().open(c)"
            >
              Edit
            </button>
          </crest-list-row>
        }
        @if (s.contacts.length >= s.max_contacts) {
          <p class="p-4 text-sm text-muted @xl:px-6">
            Three is the most. Remove one to add another.
          </p>
        } @else if (s.contacts.length) {
          <button crest-add-row type="button" (click)="sheet().open()">Add a contact</button>
        }
      </crest-section>

      <crest-section heading="The text" description="What's waiting when your messages open.">
        <crest-row label="Pre-populate the message" hint="Off opens an empty text.">
          <crest-switch
            bare
            [checked]="s.prepopulate"
            (asked)="store.update({ prepopulate: $event })"
          />
        </crest-row>
        @if (s.prepopulate) {
          <form class="block divide-y divide-line" (submit)="saveMessage($event)">
            <crest-row
              label="Your message"
              hint="Typed for you. You can still edit it before you send."
              [field]="true"
            >
              <textarea
                crestRowControl
                rows="4"
                maxlength="300"
                [value]="message()"
                (input)="message.set($any($event.target).value)"
              ></textarea>
            </crest-row>
            <crest-save-row
              [dirty]="message() !== s.message"
              [busy]="store.busy()"
              [saved]="saved()"
              (undo)="message.set(s.message)"
            />
          </form>
        }
      </crest-section>

      @if (context(); as c) {
        <crest-section heading="On this device" [description]="depends()">
          <div class="flex flex-col gap-1 p-4 @xl:px-6">
            <p class="font-semibold">{{ device }}</p>
            <p class="text-muted">{{ words() }}</p>
          </div>
        </crest-section>
      }
    }
    <crest-contact-sheet />`,
})
export class TrustedContactsPage {
  protected readonly store = inject(TrustedContactsStore);
  private readonly navigator = inject(NAVIGATOR);
  protected readonly tabs = useTabs(SUPPORT_ITEMS);
  protected readonly sheet = viewChild.required(ContactSheetComponent);

  /** What is typed. A reload (any other write) must not throw away an unsaved draft. */
  protected readonly message = linkedSignal<string, string>({
    source: () => this.store.support()?.message ?? '',
    computation: (saved, last) => (last && last.value !== last.source ? last.value : saved),
  });
  protected readonly saved = signal(false);
  protected readonly context = signal<DeploymentContext | null>(null);
  protected readonly device = deviceName(this.navigator.userAgent, this.navigator.maxTouchPoints);

  protected readonly depends = computed(() => {
    const os = this.context()?.os;
    const what = os === 'ios' || os === 'android' ? 'phone' : 'computer';
    return `It depends on your ${what} and browser.`;
  });
  protected readonly words = computed(() => {
    const os = this.context()?.os ?? 'other';
    return DEVICE_WORDS[smsSupport(os)](os === 'android' ? 'your texting app' : 'Messages');
  });

  constructor() {
    useWideFooter();
    registerIcons(KIT_ICONS);
    void this.store.load();
    void inject(DeploymentService)
      .getDeploymentContext()
      .then((c) => this.context.set(c))
      .catch(() => undefined); // the section is only a description; leave it out
  }

  protected async saveMessage(event: Event): Promise<void> {
    event.preventDefault();
    const sent = this.message();
    const ok = await this.store.update({ message: sent });
    // Show what was kept (the server trims; blank is the default), unless they typed on.
    if (ok && this.message() === sent) this.message.set(this.store.support()?.message ?? '');
    this.saved.set(ok);
  }
}
