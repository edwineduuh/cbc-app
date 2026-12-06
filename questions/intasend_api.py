"""
IntaSend M-Pesa STK Push Integration
Replaces Daraja API - works with individual Buy Goods Till via IntaSend.
"""
import os
import re
import logging
import requests

logger = logging.getLogger('mpesa')

SAFARICOM_PREFIXES = re.compile(r'^254(7[0-9]{8}|1[0-9]{8})$')
INTASEND_STK_URL = 'https://api.intasend.com/api/v1/payment/collection/'

# Invoice states IntaSend reports while a payment is still in flight.
UNREACHABLE = ("We couldn't send the M-Pesa prompt just now. Check the number and try again "
               "in a minute.")

INTERMEDIATE_STATES ={'PENDING', 'PROCESSING', 'INITIATED', 'RETRY'}
PAID_STATES = {'COMPLETE', 'CLEARING'}
FAILED_STATES = {'FAILED', 'CANCELLED', 'TIMEOUT'}


def lookup_invoice(invoice_id):
    """Ask IntaSend for an invoice's real state.

    Returns (STATE, amount, reference), or None when it cannot be checked -
    no INTASEND_API_TOKEN, a network error, or a non-200 answer. Every
    payment path (webhook and status polls) settles from this answer, never
    from what a request body claims.
    """
    api_token = os.getenv('INTASEND_API_TOKEN', '')
    if not api_token or not invoice_id:
        return None
    inv_id = str(invoice_id)
    if not inv_id.startswith('INV_'):
        inv_id = f'INV_{inv_id}'
    try:
        resp = requests.get(f'{INTASEND_STK_URL}{inv_id}/',
                            headers={'Authorization': f'Token {api_token}'}, timeout=10)
        if resp.status_code != 200:
            logger.warning("IntaSend lookup invoice=%s http=%s", invoice_id, resp.status_code)
            return None
        data = resp.json()
    except Exception as e:
        logger.warning("IntaSend lookup failed for invoice=%s: %s", invoice_id, e)
        return None
    invoice = data.get('invoice') or data
    state = (invoice.get('state') or data.get('state') or '').upper().strip()
    amount = invoice.get('value') or data.get('value')
    ref = (invoice.get('mpesa_reference') or invoice.get('payment_reference')
           or data.get('mpesa_reference') or '')
    return state, amount, ref


class IntaSendAPI:

    def __init__(self):
        self.token = os.getenv('INTASEND_API_TOKEN', '')
        self.publishable_key = os.getenv('INTASEND_PUBLISHABLE_KEY', '')

    @staticmethod
    def normalize_phone(raw_phone):
        """Normalize phone to 2547XXXXXXXX. Returns (phone, error_message)."""
        phone = raw_phone.strip().replace(' ', '').replace('-', '')
        if phone.startswith('+'):
            phone = phone[1:]
        if phone.startswith('0'):
            phone = '254' + phone[1:]
        if not phone.startswith('254'):
            return None, 'Phone number must start with 07, 01, +254, or 254'
        if len(phone) != 12:
            return None, 'Invalid phone number length'
        if not SAFARICOM_PREFIXES.match(phone):
            return None, 'Only Safaricom numbers (07xx / 01xx) are supported for M-Pesa'
        return phone, None

    def stk_push(self, phone_number, amount, api_ref, name='', email=''):
        """Send M-Pesa STK Push via IntaSend.
        Returns {'success': True, 'invoice_id': '...'} or {'success': False, 'error': '...'}.
        """
        headers = {
            'Authorization': f'Token {self.token}',
            'Content-Type': 'application/json',
        }
        payload = {
            'public_key': self.publishable_key,
            'currency': 'KES',
            'method': 'M-PESA',
            'amount': int(amount),
            'phone_number': phone_number,
            'api_ref': api_ref,
        }
        if name:
            payload['name'] = name
        if email:
            payload['email'] = email

        logger.info("IntaSend STK Push → phone=%s amount=%s ref=%s", phone_number, int(amount), api_ref)

        try:
            resp = requests.post(INTASEND_STK_URL, json=payload, headers=headers, timeout=30)
            data = resp.json()
            if resp.status_code in (200, 201) and 'invoice' in data:
                invoice_id = data['invoice']['invoice_id']
                logger.info("IntaSend STK Push accepted: invoice_id=%s", invoice_id)
                return {'success': True, 'invoice_id': invoice_id}
            detail = data.get('details') or data.get('message') or str(data)
            logger.warning("IntaSend STK Push failed (HTTP %s): %s", resp.status_code, detail)
            # The raw IntaSend reply is for the logs; the payer gets a sentence.
            return {'success': False, 'error': UNREACHABLE, 'detail': str(detail)}
        except requests.exceptions.Timeout:
            logger.error("IntaSend STK Push timed out")
            return {'success': False, 'error': "M-Pesa took too long to answer. Please try again."}
        except Exception as e:
            logger.exception("IntaSend STK Push error: %s", e)
            return {'success': False, 'error': UNREACHABLE, 'detail': str(e)}
