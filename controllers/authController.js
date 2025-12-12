import TessituraClient from "../tessituraClient.js";

export const forgotPassword = async (req, res) => {
  const { email } = req.body;

  try {
    const client = new TessituraClient();

    // 1️⃣ Create Tessitura session
    await client.createSession();

    // 2️⃣ Call Tessitura endpoint to send reset email
    const data = await client.post(
      `/Web/Session/${client.sessionKey}/Login/SendCredentials`,
      {
        EmailAddress: email,
        LoginTypeId: 1
      }
    );

    return res.json({ success: true, data });

  } catch (error) {
    console.log("FORGOT PASSWORD ERROR:", error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      msg: "Failed to send reset email",
      detail: error.response?.data
    });
  }
};



export const resetPassword = async (req, res) => {
  const { email, token, newPassword } = req.body;

  try {
    const client = new TessituraClient();

    // 1️⃣ Create session
    await client.createSession();

    // 2️⃣ Validate token
    const loginResult = await client.post(
      `/Web/Session/${client.sessionKey}/Login/Token`,
      {
        EmailAddress: email,
        ForgotLoginToken: token,
        LoginTypeId: 1
      }
    );

    const constituentId = loginResult?.Constituent?.Id;
    if (!constituentId) {
      return res.json({
        success: false,
        msg: "Invalid or expired reset token"
      });
    }

    // 3️⃣ Update password
    await client.put(
      `/Web/Session/${client.sessionKey}/WebLogins`,
      {
        LoginName: email,
        NewLoginName: email,
        Password: "", // old password not required since token was used
        NewPassword: newPassword,
        EmailAddress: email,
        NewEmailAddress: email,
        LoginTypeId: 1
      }
    );

    return res.json({ success: true });

  } catch (error) {
    console.log("RESET PASSWORD ERROR:", error.response?.data || error.message);

    return res.status(500).json({
      success: false,
      msg: "Failed to reset password",
      detail: error.response?.data
    });
  }
};
