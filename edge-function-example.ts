// Пример Edge Function для отправки email уведомлений
// Файл: supabase/functions/send-verification-email/index.ts

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Обработка CORS preflight запросов
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { verificationId, status, email } = await req.json()

    if (!verificationId || !status || !email) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Создаём клиент Supabase с service role key
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!)

    // Получаем данные верификации
    const { data: verification, error: fetchError } = await supabase
      .from('verifications')
      .select('*')
      .eq('id', verificationId)
      .single()

    if (fetchError) {
      throw new Error(`Failed to fetch verification: ${fetchError.message}`)
    }

    // Формируем email контент
    const isApproved = status === 'approved'
    const subject = isApproved 
      ? '✅ Верификация одобрена' 
      : '❌ Верификация отклонена'
    
    const statusText = isApproved
      ? 'Ваша верификация успешно одобрена!'
      : 'К сожалению, ваша верификация была отклонена. Пожалуйста, попробуйте снова.'

    const statusColor = isApproved ? '#10b981' : '#ef4444'
    const statusIcon = isApproved ? '✅' : '❌'

    // HTML шаблон email
    const html = `
      <!DOCTYPE html>
      <html lang="ru">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${subject}</title>
      </head>
      <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f5f5f5;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 20px;">
          <tr>
            <td align="center">
              <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                <!-- Header -->
                <tr>
                  <td style="background: linear-gradient(135deg, #00d4aa 0%, #00b894 100%); padding: 30px; text-align: center;">
                    <h1 style="margin: 0; color: #ffffff; font-size: 24px;">Верификация личности</h1>
                  </td>
                </tr>
                <!-- Content -->
                <tr>
                  <td style="padding: 30px;">
                    <p style="margin: 0 0 20px 0; color: #333; font-size: 16px; line-height: 1.6;">
                      Здравствуйте!
                    </p>
                    <div style="background-color: ${statusColor}15; border-left: 4px solid ${statusColor}; padding: 20px; margin: 20px 0; border-radius: 4px;">
                      <p style="margin: 0; font-size: 20px; font-weight: bold; color: ${statusColor};">
                        ${statusIcon} ${statusText}
                      </p>
                    </div>
                    <table width="100%" cellpadding="0" cellspacing="0" style="margin: 20px 0;">
                      <tr>
                        <td style="padding: 10px 0; border-bottom: 1px solid #e5e5e5;">
                          <strong style="color: #666;">ID верификации:</strong>
                        </td>
                        <td style="padding: 10px 0; border-bottom: 1px solid #e5e5e5; text-align: right; color: #333;">
                          ${verificationId}
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; border-bottom: 1px solid #e5e5e5;">
                          <strong style="color: #666;">Дата проверки:</strong>
                        </td>
                        <td style="padding: 10px 0; border-bottom: 1px solid #e5e5e5; text-align: right; color: #333;">
                          ${new Date().toLocaleString('ru-RU', { 
                            year: 'numeric', 
                            month: 'long', 
                            day: 'numeric', 
                            hour: '2-digit', 
                            minute: '2-digit' 
                          })}
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0;">
                          <strong style="color: #666;">Статус:</strong>
                        </td>
                        <td style="padding: 10px 0; text-align: right;">
                          <span style="background-color: ${statusColor}; color: white; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: bold;">
                            ${isApproved ? 'ОДОБРЕНО' : 'ОТКЛОНЕНО'}
                          </span>
                        </td>
                      </tr>
                    </table>
                    ${!isApproved ? `
                      <p style="margin: 20px 0 0 0; color: #666; font-size: 14px; line-height: 1.6;">
                        Если у вас возникли вопросы, пожалуйста, свяжитесь с нашей службой поддержки.
                      </p>
                    ` : ''}
                  </td>
                </tr>
                <!-- Footer -->
                <tr>
                  <td style="background-color: #f9f9f9; padding: 20px; text-align: center; border-top: 1px solid #e5e5e5;">
                    <p style="margin: 0; color: #999; font-size: 12px; line-height: 1.6;">
                      Это автоматическое уведомление. Пожалуйста, не отвечайте на это письмо.<br>
                      © 2024 Безопасная верификация. Все права защищены.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `

    // Отправляем email через Resend
    const emailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: 'Верификация <verification@yourdomain.com>',
        to: [email],
        subject: subject,
        html: html,
      }),
    })

    if (!emailResponse.ok) {
      const errorData = await emailResponse.text()
      throw new Error(`Failed to send email: ${errorData}`)
    }

    const emailData = await emailResponse.json()

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: 'Email sent successfully',
        emailId: emailData.id 
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  } catch (error) {
    console.error('Error:', error)
    return new Response(
      JSON.stringify({ 
        error: error.message || 'Internal server error' 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})

