import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { settle } from '../../../testing';
import { IntegrationFormPage } from '../../../../../src/client/src/app/features/integrations/integration-form.page';
import { IntegrationsApi } from '../../../../../src/client/src/app/features/integrations/integrations-api';

const KIND = {
  kind: 'fax',
  label: 'Fax',
  secrets: [],
  config_schema: {
    properties: {
      base_url: { type: 'string', title: 'Address' },
      brand_new: { type: 'string', title: 'Something new' },
    },
  },
};

describe('the service form', () => {
  it('puts a field it has never heard of under Connection', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: IntegrationsApi, useValue: { catalog: () => of([KIND]) } },
      ],
    });
    const f = TestBed.createComponent(IntegrationFormPage);
    f.componentRef.setInput('kind', 'fax');
    await settle();
    f.detectChanges();
    const sections = Array.from((f.nativeElement as HTMLElement).querySelectorAll('crest-section'));
    const under = (heading: string) =>
      sections.find((s) => s.querySelector('h2')!.textContent!.trim() === heading)!.textContent!;
    expect(under('The service')).toContain('Address');
    expect(under('Connection')).toContain('Something new');
    expect(under('The service')).not.toContain('Something new');
  });
});
