import type { APIRoute } from 'astro';
import { buildIdeaEmail } from '../../utils/emailTemplates';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const form = await request.formData();

    // lunghezze massime e niente a capo nei campi brevi (finiscono nell'oggetto della mail)
    const breve = (k: string, max: number) => (form.get(k) || '').toString().replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
    const nome = breve('nome', 60);
    const cognome = breve('cognome', 60);
    const email = breve('email', 120);
    const telefono = breve('telefono', 30);
    const idea = (form.get('idea') || '').toString().trim().slice(0, 5000);
    const honeypot = (form.get('website') || '').toString().trim();

    // Anti-spam: campo nascosto compilato o link nel nome/cognome = bot.
    // Risponde "inviato" senza mandare la mail, così il bot non si adatta.
    const urlRx = /https?:|:\/\/|www\./i;
    if (honeypot || urlRx.test(nome) || urlRx.test(cognome)) {
      return new Response('', {
        status: 303,
        headers: {
          Location: '/suggerisci-idea?inviato=1',
        },
      });
    }

    // Validazione minima lato server. Nome e cognome sono facoltativi: si può
    // suggerire in forma anonima, quindi l'unico campo obbligatorio è l'idea.
    if (!idea || idea.length < 10) {
      return new Response('', {
        status: 303,
        headers: {
          Location: '/suggerisci-idea?errore=1',
        },
      });
    }

    const mittente = [nome, cognome].filter(Boolean).join(' ');
    const subject = mittente ? `Nuova idea da ${mittente}` : 'Nuova idea (anonima)';
    const html = buildIdeaEmail({
      nome: nome || undefined,
      cognome: cognome || undefined,
      email: email || undefined,
      telefono: telefono || undefined,
      idea,
    });

    const RESEND_API_KEY = (locals as any)?.runtime?.env?.RESEND_API_KEY || import.meta.env.RESEND_API_KEY;
    if (!RESEND_API_KEY) {
      console.error('Missing RESEND_API_KEY environment variable');
      return new Response('', {
        status: 303,
        headers: {
          Location: '/suggerisci-idea?errore=1',
        },
      });
    }

    // Invio email via Resend (compatibile con Cloudflare Workers)
    const payload = {
      from: 'Suggerimenti Pro Loco <onboarding@resend.dev>',
      to: ['pro.piedelpoggio@gmail.com'],
      reply_to: email || undefined,
      subject,
      html,
    };

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error('Resend API error:', res.status, errorText);
      return new Response('', {
        status: 303,
        headers: {
          Location: '/suggerisci-idea?errore=1',
        },
      });
    }

    return new Response('', {
      status: 303,
      headers: {
        Location: '/suggerisci-idea?inviato=1',
      },
    });
  } catch (error) {
    console.error('Error in POST /api/suggerisci-idea:', error);
    return new Response('', {
      status: 303,
      headers: {
        Location: '/suggerisci-idea?errore=1',
      },
    });
  }
};
