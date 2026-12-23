import { TestBed } from '@angular/core/testing';
import { LayoutService } from '../../../../src/client/src/app/layout/layout.service';

describe('LayoutService', () => {
  it('shows the footer slip link by default', () => {
    expect(TestBed.inject(LayoutService).footerSlip()).toBe(true);
  });
});
