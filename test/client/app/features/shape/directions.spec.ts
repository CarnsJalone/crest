import { splitStep } from '../../../../../src/client/src/app/features/shape/directions';

describe('splitStep', () => {
  it('leaves a plain sentence alone', () => {
    expect(splitStep('Unzip crest-config.zip.')).toEqual({
      text: 'Unzip crest-config.zip.',
      command: '',
    });
  });

  it('pulls a trailing command out to be copied', () => {
    expect(splitStep('Check them: crest validate /srv/config')).toEqual({
      text: 'Check them:',
      command: 'crest validate /srv/config',
    });
    expect(splitStep('Restart the server: docker restart crest-1').command).toBe(
      'docker restart crest-1',
    );
  });

  it('handles the development hint', () => {
    const s = splitStep(
      'Stop the server and start it again. (On a development machine: uv run uvicorn crest.main:create_app --factory)',
    );
    expect(s.command).toBe('uv run uvicorn crest.main:create_app --factory');
    expect(s.text).toContain('development machine');
  });
});
