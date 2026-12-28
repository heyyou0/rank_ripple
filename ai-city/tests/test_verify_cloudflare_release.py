import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import verify_cloudflare_release as verify

def response(value):
    return io.BytesIO(json.dumps(value).encode())

class DeploymentTest(unittest.TestCase):
    def test_digest_match_and_mismatch(self):
        with patch.object(verify, 'urlopen', return_value=response({'version':'0.11.0','editionSha256':'abc'})):
            self.assertTrue(verify.matches('0.11.0','abc'))
        with patch.object(verify, 'urlopen', return_value=response({'version':'0.11.0','editionSha256':'old'})):
            self.assertFalse(verify.matches('0.11.0','abc'))
        with patch.object(verify, 'urlopen', side_effect=URLError('offline')):
            self.assertFalse(verify.matches('0.11.0','abc'))

        with patch.object(verify, 'urlopen', return_value=response({'version':'0.11.0','editionSha256':'abc'})) as mock:
            self.assertTrue(verify.matches('0.11.0','abc'))
            req=mock.call_args.args[0]
            self.assertEqual(req.full_url,verify.URL)
            self.assertEqual(req.get_header('Cache-control'),'no-cache')
        with patch.object(verify, 'urlopen', side_effect=HTTPError(verify.URL,403,'Forbidden',None,None)):
            with patch('builtins.print') as log:
                self.assertFalse(verify.matches('0.11.0','abc'))
                self.assertIn('403', log.call_args.args[0])

    def test_diagnose_compares_query_and_canonical(self):
        with patch.object(verify, 'probe', side_effect=[False, True, True]) as mock:
            self.assertTrue(verify.diagnose('0.11.0', 'abc'))
            calls = mock.call_args_list
            self.assertTrue(calls[0].args[2].startswith(verify.URL+'?check='))
            self.assertEqual(calls[1].args[2],verify.URL)
            self.assertEqual(calls[0].args[3],calls[1].args[3])
            self.assertEqual(calls[2].args[2],verify.URL)
        with patch.object(verify, 'probe', side_effect=[True,True,False]):
            self.assertFalse(verify.diagnose('0.11.0','abc'))

    def test_hook_target(self):
        hook='https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/fake-test'
        with patch.object(verify, 'urlopen', return_value=response({'success':True,'result':{'branch':'feature/cloudflare-deploy','worker':'rankripple'}})) as mock:
            verify.trigger(hook)
            self.assertEqual(mock.call_args.args[0].method,'POST')
        with patch.object(verify, 'urlopen', return_value=response({'success':True,'result':{'branch':'main'}})):
            with self.assertRaises(ValueError):verify.trigger(hook)
        with patch.object(verify, 'urlopen') as mock:
            with self.assertRaises(ValueError):verify.trigger('https://other.example/fake')
            mock.assert_not_called()

    def test_poll_only_when_needed(self):
        with patch.object(verify,'matches',side_effect=[False,True]),patch.object(verify.time,'sleep') as wait:
            self.assertTrue(verify.poll('0.11.0','abc',3))
            wait.assert_called_once()
        with patch.object(verify,'matches',return_value=False),patch.object(verify.time,'sleep'):
            self.assertFalse(verify.poll('0.11.0','abc',2))
